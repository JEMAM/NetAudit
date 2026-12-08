"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Cpu,
  Download,
  Network,
  Play,
  Radio,
  Router,
  Shield,
  ShieldAlert,
  Wifi,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  api,
  AuditDetail,
  AuditSummaryItem,
  SEVERITY_META,
  Severity,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge, Input } from "@/components/ui/primitives";

const CATEGORY_LABELS: Record<string, string> = {
  mikrotik: "MikroTik",
  lan: "LAN",
  wifi: "Wi-Fi",
  performance: "Performance",
};

const TOOLTIP_STYLE = {
  backgroundColor: "rgba(11, 18, 32, 0.94)",
  borderColor: "rgba(6, 182, 212, 0.35)",
  borderRadius: "8px",
  color: "#e2e8f0",
  fontSize: "12px",
};

export default function DashboardPage() {
  const [audits, setAudits] = useState<AuditSummaryItem[]>([]);
  const [detail, setDetail] = useState<AuditDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const list = await api.listAudits();
        setAudits(list);
        if (list.length > 0) {
          const d = await api.getAudit(list[0].id);
          setDetail(d);
        }
      } catch {
        // ignore until API ready
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const filteredFindings = useMemo(() => {
    if (!detail) return [];
    return detail.findings.filter((f) => {
      if (severityFilter !== "all" && f.severity !== severityFilter) return false;
      if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
      if (
        search &&
        !f.title.toLowerCase().includes(search.toLowerCase()) &&
        !f.rule_id.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [detail, severityFilter, categoryFilter, search]);

  const severityChartData = useMemo(() => {
    if (!detail) return [];
    return (["critical", "high", "medium", "low", "info"] as Severity[])
      .map((sev) => ({
        key: sev,
        name: SEVERITY_META[sev].label,
        value: detail.severity_counts[sev] || 0,
        color: SEVERITY_META[sev].color,
      }))
      .filter((x) => x.value > 0 || x.key !== "info");
  }, [detail]);

  const stackedCategoryData = useMemo(() => {
    if (!detail) return [];
    const cats = ["mikrotik", "lan", "wifi", "performance"];
    return cats.map((cat) => {
      const items = detail.findings.filter((f) => f.category === cat);
      return {
        name: CATEGORY_LABELS[cat],
        critical: items.filter((f) => f.severity === "critical").length,
        high: items.filter((f) => f.severity === "high").length,
        medium: items.filter((f) => f.severity === "medium").length,
        low: items.filter((f) => f.severity === "low").length,
      };
    });
  }, [detail]);

  const radarDomainData = useMemo(() => {
    if (!detail) return [];
    const penaltyWeight: Record<string, number> = {
      critical: 18,
      high: 11,
      medium: 6,
      low: 3,
      info: 0,
    };
    const domainScore = (cat: string) => {
      const p = detail.findings
        .filter((f) => f.category === cat)
        .reduce((acc, f) => acc + (penaltyWeight[f.severity] || 0), 0);
      return Math.max(10, 100 - p);
    };
    const cvePenalty = detail.matched_cves.length * 16;
    return [
      { domain: "MikroTik", score: domainScore("mikrotik") },
      { domain: "LAN", score: domainScore("lan") },
      { domain: "Wi-Fi", score: domainScore("wifi") },
      { domain: "Performance", score: domainScore("performance") },
      { domain: "CVEs", score: Math.max(10, 100 - cvePenalty) },
    ];
  }, [detail]);

  const telemetryBarData = useMemo(() => {
    const perf = detail?.snapshot?.performance;
    if (!perf) return [];
    return [
      { metric: "Lat. GW", ms: perf.gateway_latency_ms ?? 0, fill: "#06b6d4" },
      { metric: "Jitter GW", ms: perf.gateway_jitter_ms ?? 0, fill: "#3b82f6" },
      { metric: "Lat. Web", ms: perf.internet_latency_ms ?? 0, fill: "#10b981" },
      { metric: "Jitter Web", ms: perf.internet_jitter_ms ?? 0, fill: "#8b5cf6" },
      { metric: "DNS Méd.", ms: perf.dns_avg_ms ?? 0, fill: "#f59e0b" },
    ];
  }, [detail]);

  const wifiChartData = useMemo(() => {
    const nets = detail?.snapshot?.wifi?.networks || [];
    return nets.map((n: any) => ({
      ssid: n.ssid.length > 14 ? `${n.ssid.slice(0, 13)}…` : n.ssid,
      sinal: n.signal_pct ?? 0,
      canal: n.channel,
      weak: ["Open", "WEP", "WPA-TKIP"].includes(n.encryption),
      wps: Boolean(n.wps_enabled),
      encryption: n.encryption,
    }));
  }, [detail]);

  const lanInventoryData = useMemo(() => {
    const hosts = detail?.snapshot?.lan?.hosts || [];
    return hosts.map((h: any) => ({
      host: h.hostname || h.ip,
      portas: (h.open_ports || []).length,
      tipo: h.device_type,
      known: Boolean(h.known),
    }));
  }, [detail]);

  const scoreGaugeData = useMemo(() => {
    const s = detail?.score ?? 0;
    const color = s >= 80 ? "#10b981" : s >= 50 ? "#f59e0b" : "#ef4444";
    return [
      { name: "Score", value: s, fill: color },
      { name: "Restante", value: Math.max(0, 100 - s), fill: "rgba(148,163,184,0.16)" },
    ];
  }, [detail]);

  if (loading) {
    return (
      <div className="py-24 text-center font-mono text-sm text-cyan-500 animate-pulse">
        Inicializando telemetria NetAudit...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Dashboard de Segurança & Rede — NetAudit
          </h1>
          <p className="text-sm text-muted-foreground">
            Nenhuma auditoria executada ainda. Inicie uma auditoria em Modo Demo ou na sua rede local autorizada.
          </p>
        </div>

        <Card className="border-dashed border-cyan-500/40 glow-cyan">
          <CardContent className="py-14 flex flex-col items-center text-center gap-4">
            <div className="rounded-full bg-cyan-500/15 border border-cyan-500/40 p-4 text-cyan-500 glow-cyan">
              <Shield className="h-9 w-9" />
            </div>
            <div className="space-y-1.5 max-w-lg">
              <h2 className="text-lg font-semibold">Centro de Operações Pronto</h2>
              <p className="text-sm text-muted-foreground">
                Execute o checklist automatizado para LAN, Wi-Fi, MikroTik RouterOS e performance com o time multiagente Agno + Ollama local.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/audit">
                <Button className="glow-cyan">
                  <Play className="h-4 w-4" /> Executar Primeira Auditoria
                </Button>
              </Link>
              <Link href="/config">
                <Button variant="outline">Configurar Escopo & MikroTik</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const perf = detail.snapshot?.performance || {};
  const mtk = detail.snapshot?.mikrotik || {};
  const riskLabel =
    detail.score >= 80
      ? "POSTURA SAUDÁVEL"
      : detail.score >= 50
      ? "ATENÇÃO MODERADA"
      : "EXPOSIÇÃO CRÍTICA";

  return (
    <div className="space-y-6">
      {/* Top HUD Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-cyan-500/20 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              Dashboard de Segurança & Rede
            </h1>
            <Badge className="bg-cyan-500/15 text-cyan-500 border-cyan-500/35 font-mono">
              {detail.mock_mode ? "Modo Demo" : "Rede Real"}
            </Badge>
            <Badge className="bg-secondary/70 text-secondary-foreground font-mono">
              {mtk.model || "MikroTik"} · RouterOS {mtk.routeros_version || "N/D"}
            </Badge>
          </div>
          <p className="text-xs font-mono text-muted-foreground">
            AUDIT_ID: {detail.id} · ROTEADOR: {mtk.identity || "N/D"} · HISTÓRICO:{" "}
            {audits.length} EXECUÇÃO(ÕES)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={api.exportUrl(detail.id, "pdf")} target="_blank" rel="noreferrer">
            <Button variant="outline" size="sm">
              <Download className="h-4 w-4" /> Exportar PDF
            </Button>
          </a>
          <Link href="/audit">
            <Button size="sm" className="glow-cyan">
              <Play className="h-4 w-4" /> Nova Auditoria
            </Button>
          </Link>
        </div>
      </div>

      {/* Row 1: Score Gauge + Severity Cards + Live Telemetry Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-4 glow-cyan">
          <CardHeader className="pb-1 flex flex-row items-center justify-between">
            <div>
              <CardTitle>Score de Postura (0–100)</CardTitle>
              <CardDescription>Avaliação determinística + IA local</CardDescription>
            </div>
            <Badge
              className={
                detail.score >= 80
                  ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/40 font-mono text-[10px]"
                  : detail.score >= 50
                  ? "bg-amber-500/15 text-amber-500 border-amber-500/40 font-mono text-[10px]"
                  : "bg-red-500/15 text-red-500 border-red-500/40 font-mono text-[10px]"
              }
            >
              {riskLabel}
            </Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
            <div className="relative h-40">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={scoreGaugeData}
                    dataKey="value"
                    startAngle={210}
                    endAngle={-30}
                    innerRadius={52}
                    outerRadius={70}
                    stroke="none"
                  >
                    {scoreGaugeData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
                <span className="text-4xl font-extrabold tabular-nums">
                  {detail.score}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  / 100 PTS
                </span>
              </div>
            </div>
            <div className="text-xs text-muted-foreground leading-relaxed bg-background/50 rounded-lg border border-cyan-500/15 p-3">
              <div className="font-mono text-[10px] uppercase text-cyan-500 mb-1">
                Resumo Executivo IA
              </div>
              {detail.executive_summary}
            </div>
          </CardContent>
        </Card>

        <div className="xl:col-span-8 grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(["critical", "high", "medium", "low", "info"] as Severity[]).map(
            (sev) => {
              const meta = SEVERITY_META[sev];
              const count = detail.severity_counts[sev] || 0;
              const isSelected = severityFilter === sev;
              return (
                <Card
                  key={sev}
                  style={{ borderTopWidth: "3px", borderTopColor: meta.color }}
                  className={`cursor-pointer hover:border-cyan-400/60 transition-all ${
                    isSelected ? "ring-2 ring-cyan-500" : ""
                  }`}
                  onClick={() =>
                    setSeverityFilter(severityFilter === sev ? "all" : sev)
                  }
                >
                  <CardContent className="p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between">
                      <Badge className={meta.badgeClass}>{meta.label}</Badge>
                    </div>
                    <div className="mt-3">
                      <div className="text-3xl font-extrabold tabular-nums">
                        {count}
                      </div>
                      <div className="font-mono text-[10px] text-muted-foreground uppercase">
                        achado(s)
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            }
          )}

          {/* Live Telemetry Strip */}
          <Card className="col-span-2 sm:col-span-5">
            <CardContent className="p-3.5 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-500 shrink-0" />
                <div>
                  <div className="text-[11px] text-muted-foreground">Latência GW</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {perf.gateway_latency_ms ?? 0} ms
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Network className="h-4 w-4 text-amber-500 shrink-0" />
                <div>
                  <div className="text-[11px] text-muted-foreground">DNS Médio</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {perf.dns_avg_ms ?? 0} ms
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-red-500 shrink-0" />
                <div>
                  <div className="text-[11px] text-muted-foreground">CPU / RAM</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {perf.router_cpu_pct ?? 0}% / {perf.router_ram_pct ?? 0}%
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-[11px] text-muted-foreground">Conntrack / MTU</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {perf.conntrack_usage_pct ?? 0}% · {perf.effective_mtu ?? 1500}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-red-500 shrink-0" />
                <div>
                  <div className="text-[11px] text-muted-foreground">CVEs Ativas</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {detail.matched_cves.length} detectada(s)
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Row 2: 6 Technological Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Chart 1: Radar Postura por Domínio */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <div>
              <CardTitle>Postura por Domínio</CardTitle>
              <CardDescription>Índice 0–100 por camada auditada</CardDescription>
            </div>
            <Badge className="font-mono text-[10px] bg-cyan-500/10 text-cyan-500 border-cyan-500/30">
              RADAR 5-EIXOS
            </Badge>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarDomainData}>
                <PolarGrid stroke="rgba(6, 182, 212, 0.2)" />
                <PolarAngleAxis dataKey="domain" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar
                  name="Score Domínio"
                  dataKey="score"
                  stroke="#06b6d4"
                  fill="#06b6d4"
                  fillOpacity={0.32}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </RadarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Chart 2: Stacked Bar Achados por Categoria x Severidade */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <div>
              <CardTitle>Categoria × Severidade</CardTitle>
              <CardDescription>Achados empilhados por camada</CardDescription>
            </div>
            <Badge className="font-mono text-[10px] bg-secondary text-secondary-foreground">
              TOTAL: {detail.findings.length}
            </Badge>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stackedCategoryData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis type="number" allowDecimals={false} fontSize={11} />
                <YAxis type="category" dataKey="name" width={78} fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="critical" name="Crítico" stackId="a" fill="#ef4444" />
                <Bar dataKey="high" name="Alto" stackId="a" fill="#f97316" />
                <Bar dataKey="medium" name="Médio" stackId="a" fill="#eab308" />
                <Bar dataKey="low" name="Baixo" stackId="a" fill="#3b82f6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Chart 3: Donut Distribuição de Severidades */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <div>
              <CardTitle>Distribuição de Severidades</CardTitle>
              <CardDescription>Proporção dos riscos detectados</CardDescription>
            </div>
            <Badge className="font-mono text-[10px] bg-cyan-500/10 text-cyan-500 border-cyan-500/30">
              DONUT
            </Badge>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={severityChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {severityChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Chart 4: Telemetria Latência vs Jitter vs DNS + Recursos */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <div>
              <CardTitle>Telemetria de Latência & DNS</CardTitle>
              <CardDescription>Comparativo em milissegundos (ms)</CardDescription>
            </div>
            <Badge className="font-mono text-[10px] bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
              PERF
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetryBarData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="metric" fontSize={11} />
                  <YAxis fontSize={11} unit="ms" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="ms" name="Tempo (ms)" radius={[5, 5, 0, 0]}>
                    {telemetryBarData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-cyan-500/15 font-mono text-[11px]">
              <div>
                <span className="text-muted-foreground">CPU: </span>
                <span className="text-red-400 font-bold">{perf.router_cpu_pct ?? 0}%</span>
              </div>
              <div>
                <span className="text-muted-foreground">Conntrack: </span>
                <span className="text-amber-400 font-bold">{perf.conntrack_usage_pct ?? 0}%</span>
              </div>
              <div>
                <span className="text-muted-foreground">Perda: </span>
                <span className="text-cyan-400 font-bold">{perf.internet_packet_loss_pct ?? 0}%</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Chart 5: Espectro & Sinal Wi-Fi */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <div>
              <CardTitle>Sinal & Segurança Wi-Fi</CardTitle>
              <CardDescription>SSIDs detectados e força de sinal (%)</CardDescription>
            </div>
            <Wifi className="h-4 w-4 text-cyan-500" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wifiChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="ssid" fontSize={11} />
                  <YAxis domain={[0, 100]} fontSize={11} unit="%" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="sinal" name="Sinal (%)" radius={[5, 5, 0, 0]}>
                    {wifiChartData.map((w: any, idx: number) => (
                      <Cell key={idx} fill={w.weak ? "#ef4444" : "#10b981"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-cyan-500/15">
              {wifiChartData.map((w: any, idx: number) => (
                <Badge
                  key={idx}
                  className={
                    w.weak
                      ? "bg-red-500/15 text-red-400 border-red-500/30 font-mono text-[10px]"
                      : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 font-mono text-[10px]"
                  }
                >
                  Ch {w.canal} · {w.encryption} {w.wps ? "· WPS" : ""}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Chart 6: Inventário de Hosts LAN & Portas Abertas */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <div>
              <CardTitle>Inventário LAN & Portas</CardTitle>
              <CardDescription>Portas expostas por dispositivo ativo</CardDescription>
            </div>
            <Badge className="font-mono text-[10px] bg-cyan-500/10 text-cyan-500 border-cyan-500/30">
              {lanInventoryData.length} HOSTS
            </Badge>
          </CardHeader>
          <CardContent className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lanInventoryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="host" fontSize={10} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="portas" name="Portas Abertas" radius={[5, 5, 0, 0]}>
                  {lanInventoryData.map((h: any, idx: number) => (
                    <Cell key={idx} fill={h.known ? "#06b6d4" : "#f59e0b"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: CVEs Correlacionadas + Tabela Priorizada de Achados */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Card className="xl:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>CVEs Correlacionadas</CardTitle>
              <CardDescription>Versão RouterOS e portas LAN</CardDescription>
            </div>
            <Badge className="bg-red-500/15 text-red-500 border-red-500/30 font-mono text-[10px]">
              {detail.matched_cves.length} ATIVAS
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {detail.matched_cves.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhuma CVE crítica aplicável detectada.
              </p>
            ) : (
              detail.matched_cves.map((cve) => (
                <div
                  key={cve.id}
                  className="rounded-lg border border-red-500/25 bg-background/50 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-cyan-400">
                      {cve.id}
                    </span>
                    <Badge className={SEVERITY_META[cve.severity].badgeClass}>
                      CVSS {cve.cvss} · {SEVERITY_META[cve.severity].label}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {cve.summary}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-8">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle>Achados Priorizados ({filteredFindings.length})</CardTitle>
              <CardDescription>
                Clique em qualquer achado para inspecionar evidências mascaradas e gerar script allowlisted.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder="Filtrar regra ou título..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-44"
              />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 rounded-md border bg-background px-2.5 text-xs"
              >
                <option value="all">Todas categorias</option>
                <option value="mikrotik">MikroTik</option>
                <option value="lan">LAN</option>
                <option value="wifi">Wi-Fi</option>
                <option value="performance">Performance</option>
              </select>
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="h-9 rounded-md border bg-background px-2.5 text-xs"
              >
                <option value="all">Todas severidades</option>
                <option value="critical">Crítico</option>
                <option value="high">Alto</option>
                <option value="medium">Médio</option>
                <option value="low">Baixo</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            {filteredFindings.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                Nenhum achado encontrado para os filtros aplicados.
              </div>
            ) : (
              <div className="divide-y divide-cyan-500/10">
                {filteredFindings.map((f) => {
                  const meta = SEVERITY_META[f.severity] || SEVERITY_META.info;
                  return (
                    <Link
                      key={f.id}
                      href={`/findings/${f.id}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 px-2.5 rounded-lg hover:bg-cyan-500/5 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className={meta.badgeClass}>{meta.label}</Badge>
                          <span className="font-mono text-xs text-cyan-500 font-semibold">
                            {f.rule_id}
                          </span>
                          <Badge className="bg-secondary text-secondary-foreground font-mono text-[10px]">
                            {CATEGORY_LABELS[f.category] || f.category}
                          </Badge>
                          {f.status === "remediated" && (
                            <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                              Corrigido
                            </Badge>
                          )}
                        </div>
                        <div className="font-medium text-sm">{f.title}</div>
                        <div className="font-mono text-[11px] text-muted-foreground truncate">
                          {f.evidence}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-xs font-medium text-cyan-500">
                        {f.routeros_commands.length > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1">
                            <Router className="h-3.5 w-3.5" /> Gerar Script
                          </span>
                        ) : (
                          <span className="text-muted-foreground inline-flex items-center gap-1">
                            <AlertTriangle className="h-3.5 w-3.5" /> Revisão manual
                          </span>
                        )}
                        <ArrowRight className="h-4 w-4" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
