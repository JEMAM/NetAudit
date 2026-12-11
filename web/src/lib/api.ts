export function getApiBase(): string {
  if (typeof window !== "undefined") {
    const custom = window.localStorage.getItem("netaudit_api_url");
    if (custom !== null) {
      return custom.trim().replace(/\/$/, "");
    }
  }
  return (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/$/, "");
}

export function setCustomApiBase(url: string): void {
  if (typeof window === "undefined") return;
  const clean = url.trim().replace(/\/$/, "");
  if (!clean) {
    window.localStorage.removeItem("netaudit_api_url");
  } else {
    window.localStorage.setItem("netaudit_api_url", clean);
  }
}

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface ConsentStatus {
  accepted: boolean;
  accepted_at: string | null;
  disclaimer: string;
}

export interface HealthStatus {
  status: string;
  core_binary_ok: boolean;
  core_binary_path: string;
  ollama_ok: boolean;
  ollama_models: string[];
  llm_models?: string[];
  embed_models?: string[];
  configured_model: string;
  active_model?: string;
  embed_model: string;
}

export interface AuditConfig {
  allowed_scope: string[];
  mikrotik_host: string;
  mikrotik_port: number;
  mikrotik_transport: "api-tls" | "api" | "ssh";
  mikrotik_username: string;
  mikrotik_password_masked: string;
  ollama_host: string;
  ollama_model: string;
  embed_model: string;
  mock_mode: boolean;
}

export interface FindingItem {
  id: number;
  audit_id: string;
  rule_id: string;
  category: string;
  title: string;
  description: string;
  severity: Severity;
  evidence: string;
  remediation: string;
  ai_explanation: string;
  routeros_commands: string[];
  rollback_commands: string[];
  cve_refs: string[];
  status: "open" | "remediated" | "rolled_back";
}

export interface CveMatch {
  id: string;
  product: string;
  cvss: number;
  severity: Severity;
  summary: string;
  remediation: string;
}

export interface AuditSummaryItem {
  id: string;
  created_at: string;
  profile: string;
  mock_mode: boolean;
  mock_profile: string;
  status: string;
  score: number;
  total_findings: number;
  severity_counts: Record<string, number>;
  category_counts: Record<string, number>;
}

export interface AuditDetail {
  id: string;
  created_at: string;
  profile: string;
  mock_mode: boolean;
  mock_profile: string;
  status: string;
  score: number;
  executive_summary: string;
  severity_counts: Record<string, number>;
  category_counts: Record<string, number>;
  snapshot: Record<string, any>;
  matched_cves: CveMatch[];
  findings: FindingItem[];
  tool_calls: Array<{
    agent_name: string;
    tool_name: string;
    args: Record<string, any>;
    ok: boolean;
    duration_ms: number;
    created_at: string;
  }>;
}

export interface RemediationPlan {
  id: string;
  audit_id: string;
  finding_id: number;
  rule_id: string;
  backup_commands: string[];
  commands: string[];
  rollback_commands: string[];
  allowlist_verified: boolean;
  validation_details: Array<{ command: string; allowed: boolean; reason: string }>;
  explanation: string;
  status: string;
  applied_at: string | null;
}

export interface AuditComparison {
  audit_a: AuditSummaryItem;
  audit_b: AuditSummaryItem;
  score_delta: number;
  resolved_findings: FindingItem[];
  new_findings: FindingItem[];
  persistent_findings: FindingItem[];
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `Erro HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  health: (ollamaHost?: string) =>
    apiFetch<HealthStatus>(
      ollamaHost
        ? `/api/health?ollama_host=${encodeURIComponent(ollamaHost)}`
        : "/api/health"
    ),
  getConsent: () => apiFetch<ConsentStatus>("/api/consent"),
  acceptConsent: (operator_name: string) =>
    apiFetch<ConsentStatus>("/api/consent", {
      method: "POST",
      body: JSON.stringify({ accepted: true, operator_name }),
    }),
  getConfig: () => apiFetch<AuditConfig>("/api/config"),
  updateConfig: (payload: any) =>
    apiFetch<AuditConfig>("/api/config", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listAudits: () => apiFetch<AuditSummaryItem[]>("/api/audits"),
  getAudit: (id: string) => apiFetch<AuditDetail>(`/api/audits/${id}`),
  startAudit: (payload: {
    profile: string;
    mock_mode: boolean;
    mock_profile: string;
    use_llm: boolean;
  }) =>
    apiFetch<{ audit_id: string; status: string }>("/api/audits", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getFinding: (id: number) => apiFetch<FindingItem>(`/api/findings/${id}`),
  generateRemediation: (auditId: string, findingId: number, useLlm = true) =>
    apiFetch<RemediationPlan>(
      `/api/audits/${auditId}/findings/${findingId}/remediation?use_llm=${useLlm}`,
      { method: "POST" }
    ),
  applyRemediation: (remId: string, confirmation_phrase: string) =>
    apiFetch<{ remediation: RemediationPlan; execution_report: any }>(
      `/api/remediations/${remId}/apply`,
      {
        method: "POST",
        body: JSON.stringify({ confirmed: true, confirmation_phrase }),
      }
    ),
  rollbackRemediation: (remId: string) =>
    apiFetch<{ remediation: RemediationPlan; rollback_report: any }>(
      `/api/remediations/${remId}/rollback`,
      { method: "POST" }
    ),
  compareAudits: (a: string, b: string) =>
    apiFetch<AuditComparison>(`/api/audits/compare?a=${a}&b=${b}`),
  exportUrl: (auditId: string, format: "json" | "md" | "pdf") =>
    `${getApiBase()}/api/audits/${auditId}/export?format=${format}`,
};

export const SEVERITY_META: Record<
  Severity,
  { label: string; color: string; badgeClass: string }
> = {
  critical: {
    label: "Crítico",
    color: "#ef4444",
    badgeClass: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
  },
  high: {
    label: "Alto",
    color: "#f97316",
    badgeClass:
      "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
  },
  medium: {
    label: "Médio",
    color: "#eab308",
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  },
  low: {
    label: "Baixo",
    color: "#3b82f6",
    badgeClass:
      "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
  },
  info: {
    label: "Info",
    color: "#64748b",
    badgeClass:
      "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30",
  },
};
