from __future__ import annotations

import json
from typing import Any

from agno.agent import Agent

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from knowledge_base import LocalKnowledgeService
from schemas.models import AgentStructuredAnalysis
from tools.core_bridge import CoreBridge


def create_mikrotik_agent(
    bridge: CoreBridge,
    kb: LocalKnowledgeService,
    host: str = "192.168.88.1",
    scope: list[str] | None = None,
    port: int = 8729,
    transport: str = "api-tls",
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
    mock: bool = True,
    mock_profile: str = "default",
    audit_id: str | None = None,
) -> Agent:
    allowed_scope = scope or ["192.168.88.0/24"]

    def collect_mikrotik_snapshot() -> str:
        """Coleta em modo somente leitura o estado de segurança do MikroTik RouterOS."""
        data = bridge.mikrotik_collect(
            host=host,
            scope=allowed_scope,
            port=port,
            transport=transport,
            mock=mock,
            mock_profile=mock_profile,
            audit_id=audit_id,
        )
        compact = {
            "identity": data.get("identity"),
            "version": data.get("routeros_version"),
            "insecure_services": data.get("enabled_insecure_services", []),
            "wan_input_drop": data.get("firewall_has_wan_input_drop"),
            "fasttrack": data.get("firewall_has_fasttrack"),
            "open_dns": data.get("open_dns_amplifier"),
            "upnp": data.get("upnp_enabled"),
            "suspicious_scripts": data.get("suspicious_scripts_count", 0),
        }
        return json.dumps(compact, ensure_ascii=False)

    def search_hardening_kb(query: str) -> str:
        """Consulta a base local de hardening MikroTik."""
        return json.dumps(kb.search(query, limit=2), ensure_ascii=False)

    kwargs = build_agent_kwargs(
        name="mikrotik_agent",
        role="Especialista em auditoria de configuração e hardening MikroTik RouterOS",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Atue apenas em modo somente leitura para auditar RouterOS v6/v7.",
            "Priorize exposição na WAN, DNS aberto, firewall sem drop, usuário admin e scripts suspeitos.",
            "Responda em pt-BR no schema JSON estruturado, nunca exibindo senhas.",
        ],
        tools=[collect_mikrotik_snapshot, search_hardening_kb],
        output_schema=AgentStructuredAnalysis,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def analyze_mikrotik_findings(
    agent: Agent,
    compact_findings: list[dict[str, Any]],
    use_llm: bool = True,
) -> AgentStructuredAnalysis:
    fallback = AgentStructuredAnalysis(
        summary=(
            f"Auditoria MikroTik identificou {len(compact_findings)} achado(s) de hardening."
            if compact_findings
            else "MikroTik RouterOS em conformidade com o baseline de segurança."
        ),
        top_priorities=[f["title"] for f in compact_findings[:5]],
        finding_notes={f["rule_id"]: f["remediation"] for f in compact_findings},
    )
    if not use_llm or not compact_findings:
        return fallback
    prompt = (
        "Interprete os principais achados de hardening MikroTik em pt-BR e destaque os 5 mais urgentes:\n"
        + json.dumps(compact_findings[:10], ensure_ascii=False)
    )
    return run_structured_with_retry(agent, prompt, AgentStructuredAnalysis, fallback)
