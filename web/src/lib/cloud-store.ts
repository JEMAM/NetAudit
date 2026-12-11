import type {
  AuditComparison,
  AuditConfig,
  AuditDetail,
  AuditSummaryItem,
  ConsentStatus,
  CveMatch,
  FindingItem,
  HealthStatus,
  RemediationPlan,
  Severity,
} from "@/lib/api";

const DISCLAIMER =
  "AVISO DE USO AUTORIZADO: O NetAudit realiza análises de rede, configurações MikroTik e diagnósticos de segurança que devem ser executados EXCLUSIVAMENTE em redes próprias ou com autorização formal explícita do proprietário.";

const BACKUP_COMMANDS = [
  "/export file=netaudit-pre-fix",
  "/system backup save name=netaudit-pre-fix",
];

const DENYLIST = [
  "/system reset-configuration",
  "/system shutdown",
  "/system reboot",
  "/user remove",
  "/file remove",
  "/tool fetch",
  "/system script add",
  "/system scheduler add",
  "/ip firewall filter flush",
];

const ALLOWLIST = [
  "/export",
  "/system backup save",
  "/system backup load",
  "/system package update",
  "/system routerboard",
  "/system ntp client",
  "/system logging",
  "/system scheduler print",
  "/system script print",
  "/user disable",
  "/user enable",
  "/user settings set",
  "/ip service set",
  "/ip service disable",
  "/ip firewall filter add",
  "/ip firewall filter remove",
  "/ip firewall nat print",
  "/ip firewall mangle add",
  "/ip dns set",
  "/ip upnp set",
  "/ip neighbor discovery-settings set",
  "/ip proxy set",
  "/ip socks set",
  "/tool mac-server",
  "/tool bandwidth-server set",
  "/snmp set",
  "/interface bridge",
  "/interface wireless",
  "/queue type",
];

const WEIGHTS: Record<Severity, number> = {
  critical: 12,
  high: 7,
  medium: 3,
  low: 1,
  info: 0,
};

interface CloudState {
  consent: ConsentStatus;
  config: AuditConfig;
  audits: Map<string, AuditDetail>;
  findingsById: Map<number, FindingItem>;
  remediations: Map<string, RemediationPlan>;
  nextFindingId: number;
}

const g = globalThis as unknown as { __netauditCloud?: CloudState };

function getStore(): CloudState {
  if (!g.__netauditCloud) {
    g.__netauditCloud = {
      consent: {
        accepted: false,
        accepted_at: null,
        disclaimer: DISCLAIMER,
      },
      config: {
        allowed_scope: ["192.168.88.0/24"],
        mikrotik_host: "192.168.88.1",
        mikrotik_port: 8729,
        mikrotik_transport: "api-tls",
        mikrotik_username: "netaudit",
        mikrotik_password_masked: "",
        ollama_host: "cloud://vercel",
        ollama_model: "cloud-deterministic",
        embed_model: "cloud-kb",
        mock_mode: true,
      },
      audits: new Map(),
      findingsById: new Map(),
      remediations: new Map(),
      nextFindingId: 1,
    };
  }
  return g.__netauditCloud;
}

export function cloudHealth(): HealthStatus {
  const s = getStore();
  return {
    status: "ok",
    core_binary_ok: true,
    core_binary_path: "vercel://cloud-engine",
    ollama_ok: true,
    ollama_models: ["cloud-deterministic"],
    llm_models: ["cloud-deterministic"],
    embed_models: ["cloud-kb"],
    configured_model: s.config.ollama_model,
    active_model: "cloud-deterministic",
    embed_model: s.config.embed_model,
  };
}

export function cloudGetConsent(): ConsentStatus {
  return getStore().consent;
}

export function cloudAcceptConsent(): ConsentStatus {
  const s = getStore();
  s.consent = {
    accepted: true,
    accepted_at: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
  return s.consent;
}

export function cloudGetConfig(): AuditConfig {
  return getStore().config;
}

export function cloudUpdateConfig(body: Partial<AuditConfig>): AuditConfig {
  const s = getStore();
  s.config = {
    ...s.config,
    ...body,
    mikrotik_password_masked: body.mikrotik_password_masked
      ? "***MASKED***"
      : s.config.mikrotik_password_masked,
  };
  return s.config;
}

function buildMockFindings(
  auditId: string,
  profile: string,
  mockProfile: string,
  startId: number
): {
  findings: FindingItem[];
  cves: CveMatch[];
  snapshot: Record<string, any>;
} {
  const hardened = mockProfile === "hardened";
  if (hardened) {
    return {
      findings: [],
      cves: [],
      snapshot: {
        mikrotik: {
          identity: "GW-Matrix-RB4011",
          model: "RB4011iGS+5HacQ2HnD",
          routeros_version: "7.16.2",
        },
        lan: {
          hosts: [
            { ip: "192.168.88.1", hostname: "gw-mikrotik", device_type: "router", known: true, open_ports: [{ port: 22 }, { port: 8729 }] },
            { ip: "192.168.88.10", hostname: "nas-escritorio", device_type: "server", known: true, open_ports: [{ port: 22 }] },
          ],
        },
        wifi: {
          networks: [
            { ssid: "Corp-Interna-5G", channel: 36, signal_pct: 92, encryption: "WPA3-SAE", wps_enabled: false },
            { ssid: "Corp-Visitantes", channel: 6, signal_pct: 84, encryption: "WPA2-AES", wps_enabled: false },
          ],
        },
        performance: {
          gateway_latency_ms: 1.4,
          gateway_jitter_ms: 0.3,
          internet_latency_ms: 11.8,
          internet_jitter_ms: 1.2,
          internet_packet_loss_pct: 0,
          dns_avg_ms: 14.5,
          effective_mtu: 1500,
          router_cpu_pct: 18,
          router_ram_pct: 34,
          conntrack_usage_pct: 12,
        },
      },
    };
  }

  const raw: Array<Omit<FindingItem, "id" | "audit_id" | "status">> = [
    {
      rule_id: "MTK-001",
      category: "mikrotik",
      title: "Versão do RouterOS desatualizada",
      description: "RouterOS v7.10.0 está abaixo da versão estável recomendada (>= 7.16.0).",
      severity: "critical",
      evidence: "Versão detectada: 7.10.0 (recomendado >= 7.16.0)",
      remediation: "Atualize o RouterOS via /system package update após backup.",
      ai_explanation: "Versões anteriores à 7.16 possuem falhas críticas de escalação de privilégio e DoS.",
      routeros_commands: ["/system package update set channel=stable", "/system package update check-for-updates"],
      rollback_commands: ["/system backup load name=netaudit-pre-fix"],
      cve_refs: ["CVE-2023-30799", "CVE-2023-32154"],
    },
    {
      rule_id: "MTK-006",
      category: "mikrotik",
      title: "Winbox, SSH ou API-SSL expostos na interface WAN",
      description: "Serviços administrativos aceitos pela interface WAN aumentam a superfície de ataque.",
      severity: "critical",
      evidence: "Winbox (8291) e SSH (22) aceitos na chain input sem restrição de WAN.",
      remediation: "Bloqueie acesso administrativo vindo da lista de interfaces WAN no firewall.",
      ai_explanation: "Expor Winbox e SSH na WAN permite ataques automatizados de força bruta e exploração de CVEs.",
      routeros_commands: ['/ip firewall filter add chain=input in-interface-list=WAN protocol=tcp dst-port=22,8291,8728,8729 action=drop comment="NetAudit: drop mgmt WAN"'],
      rollback_commands: ['/ip firewall filter remove [find comment="NetAudit: drop mgmt WAN"]'],
      cve_refs: ["CVE-2018-14847", "CVE-2023-30799"],
    },
    {
      rule_id: "MTK-012",
      category: "mikrotik",
      title: "DNS aberto para solicitações remotas (amplificação)",
      description: "allow-remote-requests=yes sem drop na porta 53 da WAN.",
      severity: "critical",
      evidence: "DNS allow-remote-requests=yes ativo sem bloqueio na porta 53 da WAN.",
      remediation: "Bloqueie UDP/TCP porta 53 vinda da interface WAN no firewall.",
      ai_explanation: "Um resolvedor aberto na WAN pode ser abusado em ataques DDoS por amplificação DNS.",
      routeros_commands: [
        '/ip firewall filter add chain=input in-interface-list=WAN protocol=udp dst-port=53 action=drop comment="NetAudit: block WAN DNS UDP"',
        '/ip firewall filter add chain=input in-interface-list=WAN protocol=tcp dst-port=53 action=drop comment="NetAudit: block WAN DNS TCP"',
      ],
      rollback_commands: ['/ip firewall filter remove [find comment="NetAudit: block WAN DNS UDP"]'],
      cve_refs: [],
    },
    {
      rule_id: "MTK-003",
      category: "mikrotik",
      title: "Usuário padrão 'admin' ativo",
      description: "A conta padrão 'admin' permanece habilitada com grupo full.",
      severity: "high",
      evidence: "Usuário padrão 'admin' ativo encontrado com grupo full.",
      remediation: "Crie um usuário nominal com senha forte e desabilite 'admin'.",
      ai_explanation: "Contas padrão são o primeiro alvo de varreduras e dicionários de força bruta.",
      routeros_commands: ["/user disable admin"],
      rollback_commands: ["/user enable admin"],
      cve_refs: ["CVE-2023-30799"],
    },
    {
      rule_id: "MTK-005",
      category: "mikrotik",
      title: "Serviços inseguros habilitados (Telnet, FTP, WWW, API)",
      description: "Protocolos em texto claro expõem credenciais na rede.",
      severity: "high",
      evidence: "Serviços em texto claro ativos: telnet, ftp, www, api.",
      remediation: "Desabilite telnet, ftp, www e api sem TLS.",
      ai_explanation: "Credenciais trafegadas sem criptografia podem ser interceptadas na LAN.",
      routeros_commands: [
        "/ip service disable telnet",
        "/ip service disable ftp",
        "/ip service disable www",
        "/ip service disable api",
      ],
      rollback_commands: ["/ip service enable api"],
      cve_refs: ["CVE-2018-14847"],
    },
    {
      rule_id: "MTK-010",
      category: "mikrotik",
      title: "Ausência de FastTrack para conexões established/related",
      description: "Sem FastTrack na chain forward, todo o tráfego passa pela CPU.",
      severity: "medium",
      evidence: "Regra action=fasttrack-connection ausente em /ip firewall filter.",
      remediation: "Habilite fasttrack-connection na chain forward.",
      ai_explanation: "Ativar FastTrack reduz drasticamente o uso de CPU no roteador sob carga.",
      routeros_commands: ['/ip firewall filter add chain=forward action=fasttrack-connection connection-state=established,related hw-offload=yes comment="NetAudit: fasttrack"'],
      rollback_commands: ['/ip firewall filter remove [find comment="NetAudit: fasttrack"]'],
      cve_refs: [],
    },
    {
      rule_id: "LAN-004",
      category: "lan",
      title: "Conflito de endereço IP duplicado detectado",
      description: "Múltiplos endereços MAC respondendo pelo mesmo IP na tabela ARP.",
      severity: "critical",
      evidence: "IP 192.168.88.44 associado a 2 MACs distintos.",
      remediation: "Audite os MACs conflitantes e habilite DHCP Snooping.",
      ai_explanation: "Conflito ARP pode causar quedas intermitentes ou indicar ARP Spoofing.",
      routeros_commands: ["/interface bridge port set [find] edge=yes"],
      rollback_commands: [],
      cve_refs: [],
    },
    {
      rule_id: "LAN-003",
      category: "lan",
      title: "Portas administrativas sensíveis expostas na LAN",
      description: "Portas SMB (445), RDP (3389), VNC (5900) e Winbox (8291) abertas.",
      severity: "high",
      evidence: "4 serviços sensíveis expostos na sub-rede 192.168.88.0/24.",
      remediation: "Segmente dispositivos em VLANs e restrinja RDP/SMB por firewall.",
      ai_explanation: "Exposição lateral de SMB e RDP facilita propagação de ransomware.",
      routeros_commands: [],
      rollback_commands: [],
      cve_refs: ["CVE-2017-0144", "CVE-2019-0708"],
    },
    {
      rule_id: "WIFI-001",
      category: "wifi",
      title: "Rede Wi-Fi com criptografia fraca (WEP / WPA-TKIP)",
      description: "Redes sem fio legadas podem ser quebradas rapidamente.",
      severity: "critical",
      evidence: "2 SSIDs utilizando criptografia insegura (WEP / WPA-TKIP).",
      remediation: "Migre imediatamente para WPA2-AES ou WPA3-SAE.",
      ai_explanation: "WEP e TKIP são vulneráveis a quebra criptográfica passiva em minutos.",
      routeros_commands: ["/interface wireless security-profiles print"],
      rollback_commands: [],
      cve_refs: [],
    },
    {
      rule_id: "WIFI-002",
      category: "wifi",
      title: "WPS (Wi-Fi Protected Setup) habilitado",
      description: "WPS via PIN é vulnerável a ataques Pixie Dust.",
      severity: "high",
      evidence: "2 SSIDs com WPS anunciado/ativo.",
      remediation: "Desative o WPS em todas as interfaces wireless.",
      ai_explanation: "Desabilitar WPS impede recuperação da senha Wi-Fi por força bruta de PIN.",
      routeros_commands: ["/interface wireless set [find] wps-mode=disabled"],
      rollback_commands: ["/interface wireless set [find] wps-mode=push-button-only"],
      cve_refs: [],
    },
    {
      rule_id: "PERF-003",
      category: "performance",
      title: "Resolução DNS lenta",
      description: "Latência DNS acima de 80 ms atrasa abertura de conexões.",
      severity: "medium",
      evidence: "Latência média DNS: 135.00 ms (limite <= 80 ms).",
      remediation: "Configure cache DNS local no RouterOS com upstreams rápidos.",
      ai_explanation: "Aumentar o cache DNS local reduz latência percebida na navegação.",
      routeros_commands: ["/ip dns set cache-size=4096KiB servers=1.1.1.1,9.9.9.9"],
      rollback_commands: [],
      cve_refs: [],
    },
    {
      rule_id: "PERF-005",
      category: "performance",
      title: "Uso elevado de CPU no roteador (84%)",
      description: "CPU elevada sob carga normal indica ausência de FastTrack ou flood.",
      severity: "high",
      evidence: "Uso de CPU do roteador em 84.00%.",
      remediation: "Ative FastTrack e revise regras de firewall/queues.",
      ai_explanation: "CPU acima de 75% provoca jitter e descarte de pacotes em horários de pico.",
      routeros_commands: [],
      rollback_commands: [],
      cve_refs: [],
    },
  ];

  const allowedCats =
    profile === "mikrotik"
      ? ["mikrotik"]
      : profile === "lan_wifi"
      ? ["lan", "wifi"]
      : profile === "performance"
      ? ["performance"]
      : ["mikrotik", "lan", "wifi", "performance"];

  const findings: FindingItem[] = raw
    .filter((r) => allowedCats.includes(r.category))
    .map((r, idx) => ({
      ...r,
      id: startId + idx,
      audit_id: auditId,
      status: "open",
    }));

  const cves: CveMatch[] = [
    {
      id: "CVE-2023-30799",
      product: "mikrotik_routeros",
      cvss: 9.1,
      severity: "critical",
      summary: "Escalação de privilégios para super-admin via Winbox/HTTP no RouterOS < 7.10.2.",
      remediation: "Atualize para RouterOS >= 7.16.0 e bloqueie gerência na WAN.",
    },
    {
      id: "CVE-2019-0708",
      product: "rdp_lan",
      cvss: 9.8,
      severity: "critical",
      summary: "Serviço RDP (3389) exposto na sub-rede sem NLA/segmentação.",
      remediation: "Habilite NLA, exija VPN e restrinja RDP por firewall.",
    },
    {
      id: "CVE-2017-0144",
      product: "smb_lan",
      cvss: 8.1,
      severity: "high",
      summary: "Exposição de serviço SMB (porta 445) sem segmentação entre hosts.",
      remediation: "Desative SMBv1 e bloqueie porta 445 entre VLANs.",
    },
  ];

  const snapshot = {
    mikrotik: {
      identity: "MikroTik-Matriz",
      model: "RB4011iGS+5HacQ2HnD",
      routeros_version: "7.10.0",
    },
    lan: {
      hosts: [
        { ip: "192.168.88.1", hostname: "gw-mikrotik", device_type: "router", known: true, open_ports: [{ port: 21 }, { port: 22 }, { port: 23 }, { port: 80 }, { port: 8291 }, { port: 8728 }] },
        { ip: "192.168.88.10", hostname: "nas-escritorio", device_type: "server", known: true, open_ports: [{ port: 22 }, { port: 445 }] },
        { ip: "192.168.88.25", hostname: "ws-financeiro-01", device_type: "workstation", known: true, open_ports: [{ port: 3389 }] },
        { ip: "192.168.88.44", hostname: "cam-recepcao-01", device_type: "iot", known: true, open_ports: [{ port: 23 }, { port: 5900 }] },
        { ip: "192.168.88.77", hostname: "192.168.88.77", device_type: "unknown", known: false, open_ports: [] },
      ],
    },
    wifi: {
      networks: [
        { ssid: "MikroTik-2201", channel: 3, signal_pct: 90, encryption: "WPA-TKIP", wps_enabled: true },
        { ssid: "IoT-Legado", channel: 8, signal_pct: 78, encryption: "WEP", wps_enabled: true },
      ],
    },
    performance: {
      gateway_latency_ms: 14.6,
      gateway_jitter_ms: 7.4,
      internet_latency_ms: 48.2,
      internet_jitter_ms: 19.5,
      internet_packet_loss_pct: 2.5,
      dns_avg_ms: 135.0,
      effective_mtu: 1452,
      router_cpu_pct: 84,
      router_ram_pct: 68,
      conntrack_usage_pct: 79,
    },
  };

  return { findings, cves, snapshot };
}

export function parseAuditId(auditId: string): { profile: string; mockProfile: string } {
  const parts = auditId.split("-");
  if (parts.length >= 4 && parts[0] === "cld") {
    return { profile: parts[1], mockProfile: parts[2] };
  }
  return { profile: "full", mockProfile: "default" };
}

export function cloudEnsureAudit(auditId: string): AuditDetail {
  const existing = getStore().audits.get(auditId);
  if (existing) return existing;
  const { profile, mockProfile } = parseAuditId(auditId);
  return cloudStartAudit(profile, mockProfile, auditId);
}

export function cloudStartAudit(
  profile: string,
  mockProfile: string,
  fixedAuditId?: string
): AuditDetail {
  const s = getStore();
  const safeProfile = ["full", "mikrotik", "lan_wifi", "performance"].includes(profile)
    ? profile
    : "full";
  const safeMock = mockProfile === "hardened" ? "hardened" : "default";
  const auditId =
    fixedAuditId ||
    `cld-${safeProfile}-${safeMock}-${Math.random().toString(16).slice(2, 8)}`;
  const startId = safeMock === "hardened" ? 2000 : 1000;
  const { findings, cves, snapshot } = buildMockFindings(
    auditId,
    safeProfile,
    safeMock,
    startId
  );

  const sevCounts: Record<string, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  const catCounts: Record<string, number> = {};
  let penalty = 0;
  for (const f of findings) {
    sevCounts[f.severity] = (sevCounts[f.severity] || 0) + 1;
    catCounts[f.category] = (catCounts[f.category] || 0) + 1;
    penalty += WEIGHTS[f.severity] || 0;
    s.findingsById.set(f.id, f);
  }
  const score = Math.max(0, Math.min(100, 100 - penalty));

  const detail: AuditDetail = {
    id: auditId,
    created_at: new Date().toISOString(),
    profile,
    mock_mode: true,
    mock_profile: mockProfile,
    status: "completed",
    score,
    executive_summary:
      findings.length === 0
        ? "Score geral 100/100. Ambiente em conformidade com o baseline de hardening NetAudit."
        : `Score geral de segurança e performance: ${score}/100. Identificados ${sevCounts.critical} achado(s) crítico(s) e ${sevCounts.high} alto(s) no modo Cloud Demo.`,
    severity_counts: sevCounts,
    category_counts: catCounts,
    snapshot,
    matched_cves: cves,
    findings,
    tool_calls: [
      { agent_name: "lan_agent", tool_name: "lan-scan", args: { mode: "cloud" }, ok: true, duration_ms: 42, created_at: new Date().toISOString() },
      { agent_name: "wifi_agent", tool_name: "wifi-scan", args: { mode: "cloud" }, ok: true, duration_ms: 28, created_at: new Date().toISOString() },
      { agent_name: "mikrotik_agent", tool_name: "mikrotik-collect", args: { mode: "cloud" }, ok: true, duration_ms: 65, created_at: new Date().toISOString() },
      { agent_name: "performance_agent", tool_name: "perf-test", args: { mode: "cloud" }, ok: true, duration_ms: 54, created_at: new Date().toISOString() },
      { agent_name: "orchestrator", tool_name: "evaluate-rules", args: { rules: 45 }, ok: true, duration_ms: 19, created_at: new Date().toISOString() },
    ],
  };

  s.audits.set(auditId, detail);
  return detail;
}

export function cloudListAudits(): AuditSummaryItem[] {
  const s = getStore();
  return Array.from(s.audits.values())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => ({
      id: a.id,
      created_at: a.created_at,
      profile: a.profile,
      mock_mode: a.mock_mode,
      mock_profile: a.mock_profile,
      status: a.status,
      score: a.score,
      total_findings: a.findings.length,
      severity_counts: a.severity_counts,
      category_counts: a.category_counts,
    }));
}

export function cloudGetAudit(id: string): AuditDetail | null {
  if (id.startsWith("cld-")) {
    return cloudEnsureAudit(id);
  }
  return getStore().audits.get(id) || null;
}

export function cloudGetFinding(id: number, fallbackAuditId?: string): FindingItem | null {
  const found = getStore().findingsById.get(id);
  if (found) return found;
  if (fallbackAuditId && fallbackAuditId.startsWith("cld-")) {
    cloudEnsureAudit(fallbackAuditId);
    return getStore().findingsById.get(id) || null;
  }
  if (id >= 1000 && id < 2000) {
    cloudEnsureAudit("cld-full-default-000000");
    return getStore().findingsById.get(id) || null;
  }
  return null;
}

export function cloudGenerateRemediation(
  auditId: string,
  findingId: number
): RemediationPlan | null {
  const s = getStore();
  let f = s.findingsById.get(findingId);
  if (!f && auditId.startsWith("cld-")) {
    cloudEnsureAudit(auditId);
    f = s.findingsById.get(findingId);
  }
  if (!f || f.audit_id !== auditId) return null;

  const details = f.routeros_commands.map((cmd) => {
    const lower = cmd.toLowerCase();
    const denied = DENYLIST.some((d) => lower.startsWith(d));
    const allowed = !denied && ALLOWLIST.some((a) => lower.startsWith(a));
    return {
      command: cmd,
      allowed,
      reason: allowed
        ? "Aprovado pela allowlist RouterOS do NetAudit."
        : "Comando bloqueado ou fora da allowlist.",
    };
  });
  const allOk = details.every((d) => d.allowed);

  const plan: RemediationPlan = {
    id: `rem_${auditId}_${findingId}`,
    audit_id: auditId,
    finding_id: findingId,
    rule_id: f.rule_id,
    backup_commands: [...BACKUP_COMMANDS],
    commands: f.routeros_commands,
    rollback_commands:
      f.rollback_commands.length > 0
        ? f.rollback_commands
        : ["/system backup load name=netaudit-pre-fix"],
    allowlist_verified: allOk,
    validation_details: details,
    explanation: `${f.remediation} (Backup prévio obrigatório e rollback preparados no modo Cloud.)`,
    status: allOk ? "pending_approval" : "blocked",
    applied_at: null,
  };
  s.remediations.set(plan.id, plan);
  return plan;
}

export function cloudApplyRemediation(
  remId: string,
  phrase: string
): { remediation: RemediationPlan; execution_report: any } | null {
  if (phrase.trim().toUpperCase() !== "CONFIRMO APLICAR") return null;
  const s = getStore();
  let plan = s.remediations.get(remId);
  if (!plan && remId.startsWith("rem_")) {
    const parts = remId.split("_");
    if (parts.length === 3) {
      plan = cloudGenerateRemediation(parts[1], Number(parts[2])) || undefined;
    }
  }
  if (!plan || !plan.allowlist_verified || plan.commands.length === 0) return null;

  plan.status = "applied";
  plan.applied_at = new Date().toISOString();
  const f = s.findingsById.get(plan.finding_id);
  if (f) f.status = "remediated";

  return {
    remediation: plan,
    execution_report: {
      summary: `Modo Cloud: backup simulado e ${plan.commands.length} comando(s) validados com rollback preparado.`,
    },
  };
}

export function cloudRollbackRemediation(
  remId: string
): { remediation: RemediationPlan; rollback_report: any } | null {
  const s = getStore();
  let plan = s.remediations.get(remId);
  if (!plan && remId.startsWith("rem_")) {
    const parts = remId.split("_");
    if (parts.length === 3) {
      plan = cloudGenerateRemediation(parts[1], Number(parts[2])) || undefined;
    }
  }
  if (!plan) return null;
  plan.status = "rolled_back";
  const f = s.findingsById.get(plan.finding_id);
  if (f) f.status = "rolled_back";
  return {
    remediation: plan,
    rollback_report: { summary: "Rollback simulado executado no modo Cloud." },
  };
}

export function cloudCompareAudits(aId: string, bId: string): AuditComparison | null {
  const a = cloudGetAudit(aId);
  const b = cloudGetAudit(bId);
  if (!a || !b) return null;
  const toSummary = (d: AuditDetail): AuditSummaryItem => ({
    id: d.id,
    created_at: d.created_at,
    profile: d.profile,
    mock_mode: d.mock_mode,
    mock_profile: d.mock_profile,
    status: d.status,
    score: d.score,
    total_findings: d.findings.length,
    severity_counts: d.severity_counts,
    category_counts: d.category_counts,
  });
  const mapA = new Map(a.findings.map((f) => [f.rule_id, f]));
  const mapB = new Map(b.findings.map((f) => [f.rule_id, f]));

  const resolved = a.findings.filter((f) => !mapB.has(f.rule_id));
  const newF = b.findings.filter((f) => !mapA.has(f.rule_id));
  const persistent = b.findings.filter((f) => mapA.has(f.rule_id));

  return {
    audit_a: toSummary(a),
    audit_b: toSummary(b),
    score_delta: b.score - a.score,
    resolved_findings: resolved,
    new_findings: newF,
    persistent_findings: persistent,
  };
}

export function cloudBuildMinimalPdf(audit: AuditDetail): Uint8Array {
  const lines = [
    `Relatorio NetAudit (Cloud) - ID ${audit.id}`,
    `Data: ${audit.created_at}`,
    `Score Geral: ${audit.score}/100`,
    `Resumo: ${audit.executive_summary}`,
    `Total de achados: ${audit.findings.length}`,
    ...audit.findings.slice(0, 20).map((f) => `[${f.severity.toUpperCase()}] ${f.rule_id} - ${f.title}`),
  ];
  const sanitize = (t: string) =>
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[()\\]/g, "");
  const streamBody =
    "BT\n/F1 11 Tf\n40 780 Td\n15 TL\n" +
    lines.map((l, i) => `${i === 0 ? "" : "T* "}(${sanitize(l).slice(0, 92)}) Tj`).join("\n") +
    "\nET";

  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
