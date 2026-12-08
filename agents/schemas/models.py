from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

Severity = Literal["critical", "high", "medium", "low", "info"]
AuditProfile = Literal["full", "mikrotik", "lan_wifi", "performance"]


class ConsentStatus(BaseModel):
    accepted: bool
    accepted_at: str | None = None
    disclaimer: str


class ConsentAcceptRequest(BaseModel):
    accepted: bool
    operator_name: str = "Operador Local"


class AuditConfig(BaseModel):
    allowed_scope: list[str] = Field(default_factory=lambda: ["192.168.88.0/24"])
    mikrotik_host: str = "192.168.88.1"
    mikrotik_port: int = 8729
    mikrotik_transport: Literal["api-tls", "api", "ssh"] = "api-tls"
    mikrotik_username: str = "netaudit"
    mikrotik_password_masked: str = ""
    ollama_host: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5-coder:7b"
    embed_model: str = "nomic-embed-text"
    mock_mode: bool = True


class AuditConfigUpdate(BaseModel):
    allowed_scope: list[str]
    mikrotik_host: str
    mikrotik_port: int = 8729
    mikrotik_transport: Literal["api-tls", "api", "ssh"] = "api-tls"
    mikrotik_username: str = "netaudit"
    mikrotik_password: str | None = None
    ollama_host: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5-coder:7b"
    embed_model: str = "nomic-embed-text"
    mock_mode: bool = True


class AuditStartRequest(BaseModel):
    profile: AuditProfile = "full"
    mock_mode: bool = True
    mock_profile: Literal["default", "hardened"] = "default"
    use_llm: bool = True


class FindingItem(BaseModel):
    id: int | None = None
    audit_id: str | None = None
    rule_id: str
    category: str
    title: str
    description: str
    severity: Severity
    evidence: str
    remediation: str
    ai_explanation: str = ""
    routeros_commands: list[str] = Field(default_factory=list)
    rollback_commands: list[str] = Field(default_factory=list)
    cve_refs: list[str] = Field(default_factory=list)
    status: Literal["open", "remediated", "rolled_back"] = "open"


class CveMatch(BaseModel):
    id: str
    product: str
    cvss: float
    severity: Severity
    summary: str
    remediation: str


class RemediationPlan(BaseModel):
    id: str | None = None
    audit_id: str
    finding_id: int
    rule_id: str
    backup_commands: list[str]
    commands: list[str]
    rollback_commands: list[str]
    allowlist_verified: bool
    validation_details: list[dict[str, Any]]
    explanation: str
    status: Literal["pending_approval", "applied", "rolled_back", "blocked"] = "pending_approval"
    applied_at: str | None = None


class ApplyRemediationRequest(BaseModel):
    confirmed: bool = False
    confirmation_phrase: str = ""


class AgentStructuredAnalysis(BaseModel):
    summary: str = Field(description="Resumo objetivo em pt-BR dos principais riscos encontrados")
    top_priorities: list[str] = Field(default_factory=list, description="Até 5 ações prioritárias")
    finding_notes: dict[str, str] = Field(default_factory=dict, description="Mapa rule_id -> explicação curta")


class RemediationStructuredOutput(BaseModel):
    explanation: str = Field(description="Explicação clara e segura do plano de correção em pt-BR")
    commands: list[str] = Field(default_factory=list, description="Comandos RouterOS sugeridos")
    rollback_commands: list[str] = Field(default_factory=list, description="Comandos de rollback")


class AuditSummaryItem(BaseModel):
    id: str
    created_at: str
    profile: str
    mock_mode: bool
    mock_profile: str
    status: str
    score: int
    total_findings: int
    severity_counts: dict[str, int]
    category_counts: dict[str, int]


class AuditDetail(BaseModel):
    id: str
    created_at: str
    profile: str
    mock_mode: bool
    mock_profile: str
    status: str
    score: int
    executive_summary: str
    severity_counts: dict[str, int]
    category_counts: dict[str, int]
    snapshot: dict[str, Any]
    matched_cves: list[CveMatch]
    findings: list[FindingItem]
    tool_calls: list[dict[str, Any]]


class AuditComparison(BaseModel):
    audit_a: AuditSummaryItem
    audit_b: AuditSummaryItem
    score_delta: int
    resolved_findings: list[FindingItem]
    new_findings: list[FindingItem]
    persistent_findings: list[FindingItem]
