from __future__ import annotations

import asyncio
import json
import os
import sys
import threading
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

# Ensure `agents/` root is on sys.path when started via `uvicorn api.main:app`
AGENTS_DIR = Path(__file__).resolve().parents[1]
if str(AGENTS_DIR) not in sys.path:
    sys.path.insert(0, str(AGENTS_DIR))

from db.database import Database
from knowledge_base import LocalKnowledgeService
from orchestrator import (
    AuditPipeline,
    filter_embed_models,
    filter_llm_models,
    list_local_ollama_models,
    resolve_ollama_model,
)
from remediation_agent import create_remediation_agent, generate_safe_remediation_plan
from report_agent import render_json_report, render_markdown_report, render_pdf_report
from schemas.models import (
    ApplyRemediationRequest,
    AuditComparison,
    AuditConfig,
    AuditConfigUpdate,
    AuditDetail,
    AuditStartRequest,
    AuditSummaryItem,
    ConsentAcceptRequest,
    ConsentStatus,
    FindingItem,
    RemediationPlan,
)
from security import ScopeError, ensure_in_scope, mask_data, validate_commands, validate_scope_entries
from tools.core_bridge import CoreBridge, CoreBridgeError, find_core_binary

REQUIRED_CONFIRM_PHRASE = "CONFIRMO APLICAR"


class AuditEventBus:
    def __init__(self) -> None:
        self.events: dict[str, list[dict[str, Any]]] = {}
        self.done: dict[str, bool] = {}

    def publish(self, audit_id: str, event: dict[str, Any]) -> None:
        self.events.setdefault(audit_id, []).append(event)
        if event.get("agent") == "orchestrator" and event.get("status") in ("completed", "error"):
            self.done[audit_id] = True


def create_app(db_path: str | Path | None = None) -> FastAPI:
    app = FastAPI(title="NetAudit API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
        allow_origin_regex=r"https://.*\.vercel\.app",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    db = Database(db_path=db_path)
    pipeline = AuditPipeline(db=db)
    bus = AuditEventBus()
    app.state.db = db
    app.state.pipeline = pipeline
    app.state.bus = bus

    def require_consent() -> None:
        if not db.get_consent().accepted:
            raise HTTPException(
                status_code=403,
                detail="Aviso de uso autorizado ainda não confirmado pelo usuário.",
            )

    @app.get("/api/health")
    def health(ollama_host: str | None = Query(None)) -> dict[str, Any]:
        cfg = db.get_config()
        target_host = ollama_host or cfg.ollama_host
        core_ok = False
        core_path = ""
        try:
            p = find_core_binary()
            core_ok = p.exists()
            core_path = str(p)
        except Exception:
            core_ok = False

        ollama_ok, models = list_local_ollama_models(target_host)
        llm_models = filter_llm_models(models)
        embed_models = filter_embed_models(models)
        _, active_model = resolve_ollama_model(target_host, cfg.ollama_model)

        return {
            "status": "ok",
            "core_binary_ok": core_ok,
            "core_binary_path": core_path,
            "ollama_ok": ollama_ok,
            "ollama_models": models,
            "llm_models": llm_models,
            "embed_models": embed_models,
            "configured_model": cfg.ollama_model,
            "active_model": active_model if ollama_ok else cfg.ollama_model,
            "embed_model": cfg.embed_model,
        }

    @app.get("/api/consent", response_model=ConsentStatus)
    def get_consent() -> ConsentStatus:
        return db.get_consent()

    @app.post("/api/consent", response_model=ConsentStatus)
    def accept_consent(req: ConsentAcceptRequest) -> ConsentStatus:
        if not req.accepted:
            raise HTTPException(status_code=400, detail="É obrigatório aceitar os termos de uso autorizado.")
        return db.set_consent(True, req.operator_name.strip() or "Operador Local")

    @app.get("/api/config", response_model=AuditConfig)
    def get_config() -> AuditConfig:
        return db.get_config()

    @app.put("/api/config", response_model=AuditConfig)
    def update_config(req: AuditConfigUpdate) -> AuditConfig:
        try:
            validate_scope_entries(req.allowed_scope)
            ensure_in_scope(req.mikrotik_host, req.allowed_scope)
        except ScopeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        existing = db.get_config()
        if req.mikrotik_password:
            os.environ["NETAUDIT_ROS_USER"] = req.mikrotik_username
            os.environ["NETAUDIT_ROS_PASS"] = req.mikrotik_password
            pw_masked = "***MASKED***"
        else:
            pw_masked = existing.mikrotik_password_masked

        updated = AuditConfig(
            allowed_scope=req.allowed_scope,
            mikrotik_host=req.mikrotik_host,
            mikrotik_port=req.mikrotik_port,
            mikrotik_transport=req.mikrotik_transport,
            mikrotik_username=req.mikrotik_username,
            mikrotik_password_masked=pw_masked,
            ollama_host=req.ollama_host,
            ollama_model=req.ollama_model,
            embed_model=req.embed_model,
            mock_mode=req.mock_mode,
        )
        return db.update_config(updated)

    @app.post("/api/audits")
    async def start_audit(req: AuditStartRequest) -> dict[str, Any]:
        require_consent()
        cfg = db.get_config()
        try:
            validate_scope_entries(cfg.allowed_scope)
            ensure_in_scope(cfg.mikrotik_host, cfg.allowed_scope)
        except ScopeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        audit_id = db.create_audit(req.profile, req.mock_mode, req.mock_profile)
        bus.events[audit_id] = []
        bus.done[audit_id] = False

        def _runner_sync() -> None:
            try:
                pipeline.run_sync(
                    audit_id=audit_id,
                    profile=req.profile,
                    mock_mode=req.mock_mode,
                    mock_profile=req.mock_profile,
                    use_llm=req.use_llm,
                    emit=lambda ev: bus.publish(audit_id, ev),
                )
            except Exception as exc:
                bus.publish(
                    audit_id,
                    {
                        "audit_id": audit_id,
                        "agent": "orchestrator",
                        "status": "error",
                        "message": str(exc),
                        "progress": 100,
                    },
                )

        threading.Thread(target=_runner_sync, daemon=True).start()
        return {"audit_id": audit_id, "status": "running"}

    @app.get("/api/audits/{audit_id}/stream")
    async def stream_audit(audit_id: str) -> StreamingResponse:
        if not db.get_audit(audit_id):
            raise HTTPException(status_code=404, detail="Auditoria não encontrada.")

        async def event_gen():
            idx = 0
            while True:
                ev_list = list(bus.events.get(audit_id, []))
                while idx < len(ev_list):
                    ev = ev_list[idx]
                    idx += 1
                    yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
                if bus.done.get(audit_id, False) and idx >= len(bus.events.get(audit_id, [])):
                    break
                audit = db.get_audit(audit_id)
                if audit and audit.status == "completed" and idx >= len(bus.events.get(audit_id, [])):
                    yield f"data: {json.dumps({'audit_id': audit_id, 'agent': 'orchestrator', 'status': 'completed', 'message': 'Auditoria concluída.', 'progress': 100, 'score': audit.score}, ensure_ascii=False)}\n\n"
                    break
                await asyncio.sleep(0.1)

        return StreamingResponse(event_gen(), media_type="text/event-stream")

    @app.get("/api/audits", response_model=list[AuditSummaryItem])
    def list_audits() -> list[AuditSummaryItem]:
        return db.list_audits()

    @app.get("/api/audits/compare", response_model=AuditComparison)
    def compare_audits(a: str = Query(...), b: str = Query(...)) -> AuditComparison:
        comp = db.compare_audits(a, b)
        if not comp:
            raise HTTPException(status_code=404, detail="Uma ou ambas as auditorias não foram encontradas.")
        return comp

    @app.get("/api/audits/{audit_id}", response_model=AuditDetail)
    def get_audit(audit_id: str) -> AuditDetail:
        audit = db.get_audit(audit_id)
        if not audit:
            raise HTTPException(status_code=404, detail="Auditoria não encontrada.")
        return audit

    @app.get("/api/findings/{finding_id}", response_model=FindingItem)
    def get_finding(finding_id: int) -> FindingItem:
        finding = db.get_finding(finding_id)
        if not finding:
            raise HTTPException(status_code=404, detail="Achado não encontrado.")
        return finding

    @app.post("/api/audits/{audit_id}/findings/{finding_id}/remediation", response_model=RemediationPlan)
    def generate_remediation(audit_id: str, finding_id: int, use_llm: bool = False) -> RemediationPlan:
        require_consent()
        finding = db.get_finding(finding_id)
        if not finding or finding.audit_id != audit_id:
            raise HTTPException(status_code=404, detail="Achado não encontrado para esta auditoria.")
        cfg = db.get_config()
        _, active_model = resolve_ollama_model(cfg.ollama_host, cfg.ollama_model)
        bridge = CoreBridge(db=db)
        kb = LocalKnowledgeService(ollama_host=cfg.ollama_host, embed_model=cfg.embed_model)
        remed_agent = create_remediation_agent(bridge, kb, active_model, cfg.ollama_host)
        plan = generate_safe_remediation_plan(remed_agent, audit_id, finding, use_llm=use_llm)
        return db.save_remediation(plan)

    @app.post("/api/remediations/{rem_id}/apply")
    def apply_remediation(rem_id: str, req: ApplyRemediationRequest) -> dict[str, Any]:
        require_consent()
        if not req.confirmed or req.confirmation_phrase.strip().upper() != REQUIRED_CONFIRM_PHRASE:
            raise HTTPException(
                status_code=400,
                detail=f"Confirmação explícita obrigatória. Digite '{REQUIRED_CONFIRM_PHRASE}'.",
            )
        plan = db.get_remediation(rem_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Plano de remediação não encontrado.")
        if not plan.commands:
            raise HTTPException(status_code=400, detail="Este achado requer revisão manual e não possui comandos automatizados.")

        all_ok, checks = validate_commands(plan.commands)
        if not all_ok:
            raise HTTPException(
                status_code=403,
                detail="Execução bloqueada: comando fora da allowlist RouterOS.",
            )

        cfg = db.get_config()
        audit = db.get_audit(plan.audit_id)
        is_mock = audit.mock_mode if audit else cfg.mock_mode
        bridge = CoreBridge(db=db)
        try:
            report = bridge.apply_remediation(
                host=cfg.mikrotik_host,
                scope=cfg.allowed_scope,
                port=cfg.mikrotik_port,
                transport=cfg.mikrotik_transport,
                commands=plan.commands,
                confirmed=True,
                mock=is_mock,
                audit_id=plan.audit_id,
            )
        except CoreBridgeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        updated = db.update_remediation_status(rem_id, "applied", plan.finding_id, "remediated")
        return {"remediation": updated, "execution_report": mask_data(report)}

    @app.post("/api/remediations/{rem_id}/rollback")
    def rollback_remediation(rem_id: str) -> dict[str, Any]:
        require_consent()
        plan = db.get_remediation(rem_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Plano de remediação não encontrado.")

        cfg = db.get_config()
        audit = db.get_audit(plan.audit_id)
        is_mock = audit.mock_mode if audit else cfg.mock_mode
        bridge = CoreBridge(db=db)
        all_ok, _ = validate_commands(plan.rollback_commands)
        if not all_ok:
            raise HTTPException(status_code=403, detail="Comando de rollback fora da allowlist.")

        report = bridge.apply_remediation(
            host=cfg.mikrotik_host,
            scope=cfg.allowed_scope,
            port=cfg.mikrotik_port,
            transport=cfg.mikrotik_transport,
            commands=plan.rollback_commands,
            confirmed=True,
            mock=is_mock,
            audit_id=plan.audit_id,
        )
        updated = db.update_remediation_status(rem_id, "rolled_back", plan.finding_id, "rolled_back")
        return {"remediation": updated, "rollback_report": mask_data(report)}

    @app.get("/api/audits/{audit_id}/export")
    def export_audit(
        audit_id: str,
        format: str = Query("json", pattern="^(json|md|pdf)$"),
    ) -> Response:
        audit = db.get_audit(audit_id)
        if not audit:
            raise HTTPException(status_code=404, detail="Auditoria não encontrada.")

        if format == "json":
            return JSONResponse(
                content=json.loads(render_json_report(audit)),
                headers={"Content-Disposition": f'attachment; filename="netaudit-{audit_id}.json"'},
            )
        if format == "md":
            md = render_markdown_report(audit)
            return Response(
                content=md.encode("utf-8"),
                media_type="text/markdown; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="netaudit-{audit_id}.md"'},
            )
        pdf_bytes = render_pdf_report(audit)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="netaudit-{audit_id}.pdf"'},
        )

    return app


app = create_app()
