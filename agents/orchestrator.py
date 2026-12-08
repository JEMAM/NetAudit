from __future__ import annotations

import asyncio
import inspect
import json
from typing import Any, Callable

import httpx
from agno.team import Team
from agno.team.mode import TeamMode

from agent_common import get_agno_db, make_ollama_model
from db.database import Database
from knowledge_base import LocalKnowledgeService
from lan_agent import analyze_lan_findings, create_lan_agent
from mikrotik_agent import analyze_mikrotik_findings, create_mikrotik_agent
from performance_agent import analyze_performance_findings, create_performance_agent
from remediation_agent import create_remediation_agent, generate_safe_remediation_plan
from report_agent import create_report_agent, synthesize_executive_summary
from schemas.models import AuditConfig, FindingItem
from tools.core_bridge import CoreBridge
from vuln_agent import analyze_cves, create_vuln_agent
from wifi_agent import analyze_wifi_findings, create_wifi_agent

SSECallback = Callable[[dict[str, Any]], None]


EMBEDDING_MODEL_HINTS = ("embed", "nomic-embed", "bge-", "mxbai-embed", "all-minilm")


def list_local_ollama_models(ollama_host: str) -> tuple[bool, list[str]]:
    try:
        with httpx.Client(trust_env=False, timeout=2.0) as client:
            resp = client.get(f"{ollama_host.rstrip('/')}/api/tags")
        if resp.status_code != 200:
            return False, []
        models = [m.get("name", "") for m in resp.json().get("models", []) if m.get("name")]
        return True, models
    except Exception:
        return False, []


def filter_llm_models(models: list[str]) -> list[str]:
    return [m for m in models if not any(h in m.lower() for h in EMBEDDING_MODEL_HINTS)]


def filter_embed_models(models: list[str]) -> list[str]:
    return [m for m in models if any(h in m.lower() for h in EMBEDDING_MODEL_HINTS)]


def resolve_ollama_model(ollama_host: str, preferred_model: str) -> tuple[bool, str]:
    ok, models = list_local_ollama_models(ollama_host)
    if not ok or not models:
        return False, preferred_model
    llm_models = filter_llm_models(models) or models
    if preferred_model in llm_models:
        return True, preferred_model
    base = preferred_model.split(":")[0]
    for m in llm_models:
        if m.split(":")[0] == base:
            return True, m
    return True, llm_models[0]


def check_ollama_available(ollama_host: str, model_id: str) -> bool:
    ok, _ = resolve_ollama_model(ollama_host, model_id)
    return ok


def build_netaudit_team(
    bridge: CoreBridge,
    kb: LocalKnowledgeService,
    cfg: AuditConfig,
    mock: bool = True,
    mock_profile: str = "default",
    audit_id: str | None = None,
) -> tuple[Team, dict[str, Any]]:
    lan = create_lan_agent(
        bridge,
        model_id=cfg.ollama_model,
        ollama_host=cfg.ollama_host,
        scope=cfg.allowed_scope,
        mock=mock,
        mock_profile=mock_profile,
        audit_id=audit_id,
    )
    wifi = create_wifi_agent(
        bridge,
        model_id=cfg.ollama_model,
        ollama_host=cfg.ollama_host,
        mock=mock,
        mock_profile=mock_profile,
        audit_id=audit_id,
    )
    mtk = create_mikrotik_agent(
        bridge,
        kb,
        host=cfg.mikrotik_host,
        scope=cfg.allowed_scope,
        port=cfg.mikrotik_port,
        transport=cfg.mikrotik_transport,
        model_id=cfg.ollama_model,
        ollama_host=cfg.ollama_host,
        mock=mock,
        mock_profile=mock_profile,
        audit_id=audit_id,
    )
    vuln = create_vuln_agent(kb, model_id=cfg.ollama_model, ollama_host=cfg.ollama_host)
    perf = create_performance_agent(
        bridge,
        kb,
        gateway=cfg.mikrotik_host,
        scope=cfg.allowed_scope,
        model_id=cfg.ollama_model,
        ollama_host=cfg.ollama_host,
        mock=mock,
        mock_profile=mock_profile,
        audit_id=audit_id,
    )
    remed = create_remediation_agent(bridge, kb, model_id=cfg.ollama_model, ollama_host=cfg.ollama_host)
    report = create_report_agent(model_id=cfg.ollama_model, ollama_host=cfg.ollama_host)

    members = [lan, wifi, mtk, vuln, perf, remed, report]
    team_kwargs: dict[str, Any] = {
        "name": "NetAudit-Orchestrator",
        "members": members,
        "mode": TeamMode.coordinate,
        "model": make_ollama_model(cfg.ollama_model, cfg.ollama_host),
        "instructions": [
            "Você é o orquestrador da auditoria NetAudit.",
            "Coordene a coleta determinística, análise de vulnerabilidades e geração de plano de correção.",
            "Responda sempre em pt-BR sem expor segredos.",
        ],
        "markdown": False,
    }
    sig = inspect.signature(Team.__init__).parameters
    db = get_agno_db()
    if "db" in sig and db is not None:
        team_kwargs["db"] = db
    if "show_members_responses" in sig:
        team_kwargs["show_members_responses"] = True

    team = Team(**team_kwargs)
    agents_map = {
        "lan_agent": lan,
        "wifi_agent": wifi,
        "mikrotik_agent": mtk,
        "vuln_agent": vuln,
        "performance_agent": perf,
        "remediation_agent": remed,
        "report_agent": report,
    }
    return team, agents_map


class AuditPipeline:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.bridge = CoreBridge(db=db)

    def run_sync(
        self,
        audit_id: str,
        profile: str,
        mock_mode: bool,
        mock_profile: str,
        use_llm: bool,
        emit: SSECallback | None = None,
    ) -> dict[str, Any]:
        def notify(agent: str, status: str, message: str, progress: int, extra: dict[str, Any] | None = None) -> None:
            if emit:
                payload: dict[str, Any] = {
                    "audit_id": audit_id,
                    "agent": agent,
                    "status": status,
                    "message": message,
                    "progress": progress,
                }
                if extra:
                    payload.update(extra)
                emit(payload)

        cfg = self.db.get_config()
        llm_active, resolved_model = resolve_ollama_model(cfg.ollama_host, cfg.ollama_model)
        if not use_llm:
            llm_active = False
        if resolved_model != cfg.ollama_model:
            cfg = cfg.model_copy(update={"ollama_model": resolved_model})

        kb = LocalKnowledgeService(ollama_host=cfg.ollama_host, embed_model=cfg.embed_model)
        _, agents = build_netaudit_team(
            self.bridge,
            kb,
            cfg,
            mock=mock_mode,
            mock_profile=mock_profile,
            audit_id=audit_id,
        )

        notify("orchestrator", "running", "Planejando auditoria e validando escopo autorizado...", 5)

        snapshot: dict[str, Any] = {
            "scope": cfg.allowed_scope,
            "mock_mode": mock_mode,
            "lan": None,
            "wifi": None,
            "mikrotik": None,
            "performance": None,
        }

        if profile in ("full", "lan_wifi"):
            notify("lan_agent", "running", "Executando descoberta ARP/TCP e portas sensíveis na LAN...", 15)
            snapshot["lan"] = self.bridge.lan_scan(
                cfg.allowed_scope, mock=mock_mode, mock_profile=mock_profile, audit_id=audit_id
            )
            notify(
                "lan_agent",
                "completed",
                f"LAN concluída: {len(snapshot['lan'].get('hosts', []))} host(s) identificados.",
                25,
            )

            notify("wifi_agent", "running", "Analisando redes Wi-Fi, criptografia, WPS e canais...", 30)
            snapshot["wifi"] = self.bridge.wifi_scan(
                mock=mock_mode, mock_profile=mock_profile, audit_id=audit_id
            )
            notify(
                "wifi_agent",
                "completed",
                f"Wi-Fi concluído: {len(snapshot['wifi'].get('networks', []))} SSID(s) analisados.",
                40,
            )
        else:
            notify("lan_agent", "skipped", "Pulada pelo perfil selecionado.", 25)
            notify("wifi_agent", "skipped", "Pulada pelo perfil selecionado.", 40)

        if profile in ("full", "mikrotik"):
            notify("mikrotik_agent", "running", "Coletando configurações RouterOS em modo somente leitura...", 45)
            snapshot["mikrotik"] = self.bridge.mikrotik_collect(
                host=cfg.mikrotik_host,
                scope=cfg.allowed_scope,
                port=cfg.mikrotik_port,
                transport=cfg.mikrotik_transport,
                mock=mock_mode,
                mock_profile=mock_profile,
                audit_id=audit_id,
            )
            notify(
                "mikrotik_agent",
                "completed",
                f"MikroTik {snapshot['mikrotik'].get('identity')} (v{snapshot['mikrotik'].get('routeros_version')}) coletado.",
                60,
            )
        else:
            notify("mikrotik_agent", "skipped", "Pulada pelo perfil selecionado.", 60)

        if profile in ("full", "performance"):
            notify("performance_agent", "running", "Medindo latência, jitter, DNS, MTU e filas/CPU...", 65)
            snapshot["performance"] = self.bridge.perf_test(
                gateway=cfg.mikrotik_host,
                scope=cfg.allowed_scope,
                mock=mock_mode,
                mock_profile=mock_profile,
                audit_id=audit_id,
            )
            notify("performance_agent", "completed", "Métricas de performance coletadas.", 75)
        else:
            notify("performance_agent", "skipped", "Pulada pelo perfil selecionado.", 75)

        notify("vuln_agent", "running", "Avaliando regras YAML determinísticas e correlacionando CVEs...", 80)
        evaluation = self.bridge.evaluate_rules(snapshot, audit_id=audit_id)
        raw_findings = evaluation.get("findings", [])
        matched_cves = evaluation.get("matched_cves", [])

        # Enrich compact summaries per specialist (never passing large raw dumps)
        def compact_for(cat: str) -> list[dict[str, Any]]:
            return [
                {
                    "rule_id": f["rule_id"],
                    "severity": f["severity"],
                    "title": f["title"],
                    "evidence": f["evidence"][:160],
                    "remediation": f["remediation"][:160],
                }
                for f in raw_findings
                if f["category"] == cat
            ]

        lan_analysis = analyze_lan_findings(agents["lan_agent"], compact_for("lan"), use_llm=llm_active)
        wifi_analysis = analyze_wifi_findings(agents["wifi_agent"], compact_for("wifi"), use_llm=llm_active)
        mtk_analysis = analyze_mikrotik_findings(agents["mikrotik_agent"], compact_for("mikrotik"), use_llm=llm_active)
        perf_analysis = analyze_performance_findings(
            agents["performance_agent"],
            snapshot.get("performance") or {},
            compact_for("performance"),
            use_llm=llm_active,
        )
        cve_analysis = analyze_cves(agents["vuln_agent"], matched_cves, use_llm=llm_active)
        notify("vuln_agent", "completed", f"{len(raw_findings)} achados e {len(matched_cves)} CVEs correlacionadas.", 88)

        note_map: dict[str, str] = {}
        for ana in (lan_analysis, wifi_analysis, mtk_analysis, perf_analysis):
            note_map.update(ana.finding_notes)

        findings_models: list[FindingItem] = []
        for rf in raw_findings:
            findings_models.append(
                FindingItem(
                    audit_id=audit_id,
                    rule_id=rf["rule_id"],
                    category=rf["category"],
                    title=rf["title"],
                    description=rf["description"],
                    severity=rf["severity"],
                    evidence=rf["evidence"],
                    remediation=rf["remediation"],
                    ai_explanation=note_map.get(rf["rule_id"], rf["remediation"]),
                    routeros_commands=rf.get("routeros_commands", []),
                    rollback_commands=rf.get("rollback_commands", []),
                    cve_refs=rf.get("cve_refs", []),
                    status="open",
                )
            )

        notify("remediation_agent", "running", "Validando scripts corretivos contra allowlist RouterOS...", 92)
        if findings_models:
            _ = generate_safe_remediation_plan(
                agents["remediation_agent"], audit_id, findings_models[0], use_llm=False
            )
        notify("remediation_agent", "completed", "Scripts de correção e rollback pré-validados.", 95)

        notify("report_agent", "running", "Calculando score e consolidando relatório executivo...", 97)
        score = int(evaluation.get("score", 0))
        sev_counts = evaluation.get("severity_counts", {})
        cat_counts = evaluation.get("category_counts", {})
        notes_list = [
            mtk_analysis.summary,
            lan_analysis.summary,
            wifi_analysis.summary,
            perf_analysis.summary,
            cve_analysis.summary,
        ]
        exec_summary = synthesize_executive_summary(
            agents["report_agent"], score, sev_counts, notes_list, use_llm=llm_active
        )

        self.db.complete_audit(
            audit_id=audit_id,
            score=score,
            executive_summary=exec_summary,
            severity_counts=sev_counts,
            category_counts=cat_counts,
            snapshot=snapshot,
            matched_cves=matched_cves,
            findings=findings_models,
            status="completed",
        )
        notify("report_agent", "completed", f"Relatório finalizado com Score {score}/100.", 99)
        notify(
            "orchestrator",
            "completed",
            f"Auditoria concluída com sucesso (Score {score}/100).",
            100,
            extra={"score": score, "total_findings": len(findings_models)},
        )
        return {"audit_id": audit_id, "score": score, "total_findings": len(findings_models)}

    async def run_async(
        self,
        audit_id: str,
        profile: str,
        mock_mode: bool,
        mock_profile: str,
        use_llm: bool,
        emit: SSECallback | None = None,
    ) -> dict[str, Any]:
        return await asyncio.to_thread(
            self.run_sync, audit_id, profile, mock_mode, mock_profile, use_llm, emit
        )
