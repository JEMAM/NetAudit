"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, GitCompare, History } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  api,
  AuditComparison,
  AuditSummaryItem,
  SEVERITY_META,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/primitives";

const TOOLTIP_STYLE = {
  backgroundColor: "rgba(11, 18, 32, 0.94)",
  borderColor: "rgba(6, 182, 212, 0.35)",
  borderRadius: "8px",
  color: "#e2e8f0",
  fontSize: "12px",
};

export default function HistoryPage() {
  const [audits, setAudits] = useState<AuditSummaryItem[]>([]);
  const [auditA, setAuditA] = useState("");
  const [auditB, setAuditB] = useState("");
  const [comp, setComp] = useState<AuditComparison | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .listAudits()
      .then((list) => {
        setAudits(list);
        if (list.length >= 2) {
          setAuditA(list[1].id);
          setAuditB(list[0].id);
        } else if (list.length === 1) {
          setAuditA(list[0].id);
          setAuditB(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleCompare() {
    if (!auditA || !auditB) return;
    const res = await api.compareAudits(auditA, auditB);
    setComp(res);
  }

  const trendData = useMemo(
    () =>
      [...audits]
        .reverse()
        .map((a) => ({
          id: a.id.slice(0, 6),
          score: a.score,
          achados: a.total_findings,
        })),
    [audits]
  );

  const compareChartData = useMemo(() => {
    if (!comp) return [];
    const sevs = [
      { key: "critical", label: "Crítico" },
      { key: "high", label: "Alto" },
      { key: "medium", label: "Médio" },
      { key: "low", label: "Baixo" },
    ];
    return sevs.map((s) => ({
      name: s.label,
      base: comp.audit_a.severity_counts[s.key] || 0,
      atual: comp.audit_b.severity_counts[s.key] || 0,
    }));
  }, [comp]);

  return (
    <div className="space-y-6">
      <div className="border-b border-cyan-500/20 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">
          Histórico & Comparação de Postura
        </h1>
        <p className="text-sm text-muted-foreground">
          Evolução temporal do score no SQLite local e comparativo detalhado entre execuções.
        </p>
      </div>

      {trendData.length > 0 && (
        <Card className="glow-cyan">
          <CardHeader>
            <CardTitle>Evolução do Score (0–100) vs Total de Achados</CardTitle>
            <CardDescription>Tendência histórica das execuções salvas</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="id" fontSize={12} />
                <YAxis domain={[0, 100]} fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="score"
                  name="Score"
                  stroke="#06b6d4"
                  strokeWidth={2.5}
                  fill="url(#scoreGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="achados"
                  name="Achados"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-cyan-500" /> Comparar Execuções
          </CardTitle>
          <CardDescription>
            Selecione uma auditoria base (A) e uma comparada (B) para visualizar o delta de correções.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 space-y-1">
              <label className="text-xs font-medium">Auditoria Base (A)</label>
              <select
                value={auditA}
                onChange={(e) => setAuditA(e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
              >
                {audits.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — Score {a.score} ({a.mock_profile})
                  </option>
                ))}
              </select>
            </div>
            <ArrowRight className="hidden sm:block h-4 w-4 mb-2.5 text-muted-foreground" />
            <div className="flex-1 space-y-1">
              <label className="text-xs font-medium">Auditoria Comparada (B)</label>
              <select
                value={auditB}
                onChange={(e) => setAuditB(e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
              >
                {audits.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — Score {a.score} ({a.mock_profile})
                  </option>
                ))}
              </select>
            </div>
            <Button onClick={handleCompare} disabled={!auditA || !auditB} className="glow-cyan">
              Comparar
            </Button>
          </div>

          {comp && (
            <div className="space-y-4 pt-4 border-t border-cyan-500/20">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-cyan-500/20 bg-background/50 p-3.5">
                  <div className="text-xs text-muted-foreground">Delta de Score</div>
                  <div
                    className={`text-2xl font-extrabold font-mono ${
                      comp.score_delta >= 0 ? "text-emerald-500" : "text-red-500"
                    }`}
                  >
                    {comp.score_delta >= 0 ? `+${comp.score_delta}` : comp.score_delta} pts
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-background/50 p-3.5">
                  <div className="text-xs text-muted-foreground">Resolvidos</div>
                  <div className="text-2xl font-extrabold font-mono text-emerald-500">
                    {comp.resolved_findings.length}
                  </div>
                </div>
                <div className="rounded-xl border border-red-500/25 bg-background/50 p-3.5">
                  <div className="text-xs text-muted-foreground">Novos Achados</div>
                  <div className="text-2xl font-extrabold font-mono text-red-500">
                    {comp.new_findings.length}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-500/20 bg-background/50 p-3.5">
                  <div className="text-xs text-muted-foreground">Persistentes</div>
                  <div className="text-2xl font-extrabold font-mono">
                    {comp.persistent_findings.length}
                  </div>
                </div>
              </div>

              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compareChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend />
                    <Bar dataKey="base" name={`Base (${comp.audit_a.id.slice(0, 6)})`} fill="#64748b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="atual" name={`Comparada (${comp.audit_b.id.slice(0, 6)})`} fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {comp.resolved_findings.length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold mb-2">Itens Corrigidos entre A e B</h4>
                  <div className="flex flex-wrap gap-2">
                    {comp.resolved_findings.map((f) => (
                      <Badge
                        key={f.rule_id}
                        className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 font-mono text-[11px]"
                      >
                        {f.rule_id}: {f.title}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-cyan-500" /> Auditorias Salvas ({audits.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : audits.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma auditoria registrada ainda.</p>
          ) : (
            <div className="divide-y divide-cyan-500/10 text-sm">
              {audits.map((a) => (
                <div
                  key={a.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-semibold text-cyan-500">{a.id}</span>{" "}
                    <span className="text-muted-foreground">
                      · {new Date(a.created_at).toLocaleString("pt-BR")} · Perfil {a.profile}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={SEVERITY_META.critical.badgeClass}>
                      Críticos: {a.severity_counts.critical || 0}
                    </Badge>
                    <Badge className="bg-cyan-500/15 text-cyan-400 border-cyan-500/30 font-mono">
                      Score: {a.score}/100
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
