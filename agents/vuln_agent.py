from __future__ import annotations

import json
from typing import Any

from agno.agent import Agent

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from knowledge_base import LocalKnowledgeService
from schemas.models import AgentStructuredAnalysis


def create_vuln_agent(
    kb: LocalKnowledgeService,
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
) -> Agent:
    def search_cve_kb(query: str) -> str:
        """Pesquisa CVEs de RouterOS e serviços LAN na base local."""
        return json.dumps(kb.search(query, limit=3), ensure_ascii=False)

    kwargs = build_agent_kwargs(
        name="vuln_agent",
        role="Analista de correlação de CVEs e conformidade CIS",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Correlacione versões RouterOS e portas expostas com CVEs conhecidas do catálogo local.",
            "Não invente códigos CVE fora do catálogo fornecido.",
            "Responda em pt-BR no schema JSON estruturado.",
        ],
        tools=[search_cve_kb],
        output_schema=AgentStructuredAnalysis,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def analyze_cves(
    agent: Agent,
    matched_cves: list[dict[str, Any]],
    use_llm: bool = True,
) -> AgentStructuredAnalysis:
    fallback = AgentStructuredAnalysis(
        summary=(
            f"Foram correlacionadas {len(matched_cves)} CVE(s) aplicáveis à versão/serviços detectados."
            if matched_cves
            else "Nenhuma CVE crítica aplicável identificada no catálogo local."
        ),
        top_priorities=[f"{c['id']} (CVSS {c['cvss']}): {c['summary']}" for c in matched_cves[:5]],
        finding_notes={c["id"]: c["remediation"] for c in matched_cves},
    )
    if not use_llm or not matched_cves:
        return fallback
    prompt = (
        "Explique o risco e a mitigação das CVEs detectadas abaixo em pt-BR:\n"
        + json.dumps(matched_cves[:6], ensure_ascii=False)
    )
    return run_structured_with_retry(agent, prompt, AgentStructuredAnalysis, fallback)
