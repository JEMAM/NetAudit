from __future__ import annotations

import json
from typing import Any

from agno.agent import Agent

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from knowledge_base import LocalKnowledgeService
from schemas.models import AgentStructuredAnalysis
from tools.core_bridge import CoreBridge


def create_performance_agent(
    bridge: CoreBridge,
    kb: LocalKnowledgeService,
    gateway: str = "192.168.88.1",
    scope: list[str] | None = None,
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
    mock: bool = True,
    mock_profile: str = "default",
    audit_id: str | None = None,
) -> Agent:
    allowed_scope = scope or ["192.168.88.0/24"]

    def run_perf_test() -> str:
        """Executa diagnóstico de latência, jitter, perda, DNS, MTU e CPU/conntrack."""
        data = bridge.perf_test(
            gateway=gateway,
            scope=allowed_scope,
            mock=mock,
            mock_profile=mock_profile,
            audit_id=audit_id,
        )
        return json.dumps(data, ensure_ascii=False)

    def search_qos_kb(query: str) -> str:
        """Consulta recomendações de QoS, CAKE, fq_codel, FastTrack e MTU/MSS."""
        return json.dumps(kb.search(query, limit=2), ensure_ascii=False)

    kwargs = build_agent_kwargs(
        name="performance_agent",
        role="Especialista em performance de rede, latência, DNS, MTU e QoS",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Diagnostique gargalos de latência, jitter, perda, DNS, MTU, CPU/RAM, conntrack e QoS.",
            "Recomende ajustes práticos (FastTrack, fq_codel/CAKE, cache DNS, MSS clamping) em pt-BR.",
        ],
        tools=[run_perf_test, search_qos_kb],
        output_schema=AgentStructuredAnalysis,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def analyze_performance_findings(
    agent: Agent,
    perf_data: dict[str, Any],
    compact_findings: list[dict[str, Any]],
    use_llm: bool = True,
) -> AgentStructuredAnalysis:
    fallback = AgentStructuredAnalysis(
        summary=(
            f"Diagnóstico de performance registrou {len(compact_findings)} gargalo(s) "
            f"(latência gateway {perf_data.get('gateway_latency_ms', 0)} ms, DNS {perf_data.get('dns_avg_ms', 0)} ms, CPU {perf_data.get('router_cpu_pct', 0)}%)."
            if compact_findings
            else "Métricas de latência, DNS, CPU e filas dentro dos parâmetros saudáveis."
        ),
        top_priorities=[f["title"] for f in compact_findings[:4]],
        finding_notes={f["rule_id"]: f["remediation"] for f in compact_findings},
    )
    if not use_llm or not compact_findings:
        return fallback
    payload = {"metrics": perf_data, "findings": compact_findings[:8]}
    prompt = "Analise o diagnóstico de performance abaixo em pt-BR:\n" + json.dumps(payload, ensure_ascii=False)
    return run_structured_with_retry(agent, prompt, AgentStructuredAnalysis, fallback)
