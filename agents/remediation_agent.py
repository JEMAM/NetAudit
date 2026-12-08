from __future__ import annotations

import json
from typing import Any

from agno.agent import Agent

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from knowledge_base import LocalKnowledgeService
from schemas.models import FindingItem, RemediationPlan, RemediationStructuredOutput
from security import BACKUP_COMMANDS, build_rollback_commands, validate_commands
from tools.core_bridge import CoreBridge


def create_remediation_agent(
    bridge: CoreBridge,
    kb: LocalKnowledgeService,
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
) -> Agent:
    def validate_routeros_commands_tool(commands: list[str]) -> str:
        """Valida lista de comandos RouterOS contra a allowlist de segurança."""
        res = bridge.validate_commands_cli(commands)
        return json.dumps(res, ensure_ascii=False)

    def search_hardening_kb(query: str) -> str:
        """Busca comandos seguros de hardening na base local."""
        return json.dumps(kb.search(query, limit=2), ensure_ascii=False)

    kwargs = build_agent_kwargs(
        name="remediation_agent",
        role="Especialista em planos de correção RouterOS com backup e rollback",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Gere apenas comandos RouterOS seguros e compatíveis com a allowlist.",
            "Nunca sugira /system reset-configuration, /user remove ou comandos destrutivos.",
            "Sempre inclua explicação objetiva em pt-BR e passos de rollback.",
        ],
        tools=[validate_routeros_commands_tool, search_hardening_kb],
        output_schema=RemediationStructuredOutput,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def generate_safe_remediation_plan(
    agent: Agent,
    audit_id: str,
    finding: FindingItem,
    use_llm: bool = True,
) -> RemediationPlan:
    base_cmds = list(finding.routeros_commands)
    base_rollback = build_rollback_commands(finding.rollback_commands)

    fallback = RemediationStructuredOutput(
        explanation=f"{finding.remediation} (Backup prévio obrigatório e rollback preparados.)",
        commands=base_cmds,
        rollback_commands=base_rollback,
    )

    if use_llm and finding.id is not None:
        prompt = (
            f"Regra: {finding.rule_id} - {finding.title}\n"
            f"Evidência: {finding.evidence}\n"
            f"Comandos sugeridos pelo motor determinístico: {json.dumps(base_cmds, ensure_ascii=False)}\n"
            "Explique em pt-BR o impacto da correção e mantenha comandos estritamente dentro da allowlist."
        )
        llm_out = run_structured_with_retry(
            agent, prompt, RemediationStructuredOutput, fallback
        )
    else:
        llm_out = fallback

    # Always enforce deterministic allowlist; if LLM added a disallowed command, fall back to deterministic commands
    candidate_cmds = llm_out.commands or base_cmds
    all_ok, checks = validate_commands(candidate_cmds)
    if not all_ok and base_cmds:
        all_ok, checks = validate_commands(base_cmds)
        candidate_cmds = base_cmds

    return RemediationPlan(
        audit_id=audit_id,
        finding_id=finding.id or 0,
        rule_id=finding.rule_id,
        backup_commands=list(BACKUP_COMMANDS),
        commands=candidate_cmds,
        rollback_commands=build_rollback_commands(llm_out.rollback_commands or base_rollback),
        allowlist_verified=all_ok,
        validation_details=[
            {"command": c.command, "allowed": c.allowed, "reason": c.reason} for c in checks
        ],
        explanation=llm_out.explanation,
        status="pending_approval" if all_ok else "blocked",
    )
