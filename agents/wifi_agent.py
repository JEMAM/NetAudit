from __future__ import annotations

import json
from typing import Any

from agno.agent import Agent

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from schemas.models import AgentStructuredAnalysis
from tools.core_bridge import CoreBridge


def create_wifi_agent(
    bridge: CoreBridge,
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
    mock: bool = True,
    mock_profile: str = "default",
    audit_id: str | None = None,
) -> Agent:
    def run_wifi_scan() -> str:
        """Coleta redes Wi-Fi, criptografia, WPS, canais e largura de banda."""
        data = bridge.wifi_scan(mock=mock, mock_profile=mock_profile, audit_id=audit_id)
        compact = {
            "platform": data.get("platform"),
            "networks_count": len(data.get("networks", [])),
            "weak_encryption": data.get("weak_encryption_count", 0),
            "wps_enabled": data.get("wps_enabled_count", 0),
            "overlapping_24ghz": data.get("overlapping_channels_24ghz", False),
            "wide_24ghz": data.get("wide_channel_24ghz", False),
            "guest_network": data.get("guest_network_present", False),
        }
        return json.dumps(compact, ensure_ascii=False)

    kwargs = build_agent_kwargs(
        name="wifi_agent",
        role="Especialista em segurança Wi-Fi, criptografia, WPS e canais",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Avalie criptografia (WEP/WPA-TKIP/WPA2/WPA3), WPS, canais 2.4 GHz e rede de convidados.",
            "Seja direto e responda em pt-BR no formato JSON estruturado.",
        ],
        tools=[run_wifi_scan],
        output_schema=AgentStructuredAnalysis,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def analyze_wifi_findings(
    agent: Agent,
    compact_findings: list[dict[str, Any]],
    use_llm: bool = True,
) -> AgentStructuredAnalysis:
    fallback = AgentStructuredAnalysis(
        summary=(
            f"Auditoria Wi-Fi detectou {len(compact_findings)} não conformidade(s) de rádio/criptografia."
            if compact_findings
            else "Configuração Wi-Fi sem vulnerabilidades críticas detectadas."
        ),
        top_priorities=[f["title"] for f in compact_findings[:3]],
        finding_notes={f["rule_id"]: f["remediation"] for f in compact_findings},
    )
    if not use_llm or not compact_findings:
        return fallback
    prompt = (
        "Explique de forma objetiva em pt-BR os achados Wi-Fi abaixo:\n"
        + json.dumps(compact_findings[:8], ensure_ascii=False)
    )
    return run_structured_with_retry(agent, prompt, AgentStructuredAnalysis, fallback)
