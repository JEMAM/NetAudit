from __future__ import annotations

import json
from typing import Any

from agno.agent import Agent

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from schemas.models import AgentStructuredAnalysis
from tools.core_bridge import CoreBridge


def create_lan_agent(
    bridge: CoreBridge,
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
    scope: list[str] | None = None,
    mock: bool = True,
    mock_profile: str = "default",
    audit_id: str | None = None,
) -> Agent:
    allowed_scope = scope or ["192.168.88.0/24"]

    def run_lan_scan() -> str:
        """Executa descoberta ARP/TCP na LAN dentro do escopo permitido."""
        data = bridge.lan_scan(allowed_scope, mock=mock, mock_profile=mock_profile, audit_id=audit_id)
        compact = {
            "hosts_count": len(data.get("hosts", [])),
            "unknown_hosts": data.get("unknown_hosts_count", 0),
            "cleartext_ports": data.get("cleartext_ports_count", 0),
            "sensitive_ports": data.get("sensitive_ports_count", 0),
            "duplicate_ips": data.get("duplicate_ips_count", 0),
            "rogue_dhcp": data.get("rogue_dhcp_detected", False),
            "segmentation": data.get("segmentation_present", False),
        }
        return json.dumps(compact, ensure_ascii=False)

    def summarize_lan_hosts() -> str:
        """Lista resumo compacto dos hosts LAN com portas abertas."""
        data = bridge.lan_scan(allowed_scope, mock=mock, mock_profile=mock_profile, audit_id=audit_id)
        hosts = [
            {
                "ip": h["ip"],
                "type": h["device_type"],
                "known": h["known"],
                "ports": [p["port"] for p in h.get("open_ports", [])],
            }
            for h in data.get("hosts", [])[:15]
        ]
        return json.dumps(hosts, ensure_ascii=False)

    kwargs = build_agent_kwargs(
        name="lan_agent",
        role="Especialista em descoberta LAN, portas expostas, ARP e segmentação",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Analise apenas os dados compactos da LAN dentro do escopo autorizado.",
            "Priorize IP duplicado, DHCP rogue, portas em texto claro e falta de segmentação.",
            "Responda sempre em pt-BR no schema JSON solicitado, sem inventar hosts.",
        ],
        tools=[run_lan_scan, summarize_lan_hosts],
        output_schema=AgentStructuredAnalysis,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def analyze_lan_findings(
    agent: Agent,
    compact_findings: list[dict[str, Any]],
    use_llm: bool = True,
) -> AgentStructuredAnalysis:
    fallback = AgentStructuredAnalysis(
        summary=(
            f"Foram identificados {len(compact_findings)} achado(s) na camada LAN."
            if compact_findings
            else "Nenhum achado crítico identificado na varredura LAN."
        ),
        top_priorities=[f["title"] for f in compact_findings[:3]],
        finding_notes={f["rule_id"]: f["remediation"] for f in compact_findings},
    )
    if not use_llm or not compact_findings:
        return fallback
    prompt = (
        "Resuma os achados LAN abaixo em pt-BR (máximo 3 frases) e priorize os riscos:\n"
        + json.dumps(compact_findings[:8], ensure_ascii=False)
    )
    return run_structured_with_retry(agent, prompt, AgentStructuredAnalysis, fallback)
