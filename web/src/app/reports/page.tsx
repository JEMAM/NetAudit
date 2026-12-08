"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FileDown, FileJson, FileText } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, AuditDetail, AuditSummaryItem, SEVERITY_META, Severity } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/primitives";

export default function ReportsPage() {
  const [audits, setAudits] = useState<AuditSummaryItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<AuditDetail | null>(null);

  useEffect(() => {
    api
      .listAudits()
      .then((list) => {
        setAudits(list);
        if (list.length > 0) setSelectedId(list[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    api.getAudit(selectedId).then(setDetail).catch(() => {});
  }, [selectedId]);

  const sevPreview = useMemo(() => {
    if (!detail) return [];
    return (["critical", "high", "medium", "low"] as Severity[]).map((s) => ({
      name: SEVERITY_META[s].label,
      qtd: detail.severity_counts[s] || 0,
      color: SEVERITY_META[s].color,
    }));
  }, [detail]);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="border-b border-cyan-500/20 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Exportar Relatórios</h1>
        <p className="text-sm text-muted-foreground">
          Gere relatórios locais sanitizados (sem credenciais ou communities SNMP) em PDF, Markdown ou JSON.
        </p>
      </div>

      <Card className="glow-cyan">
        <CardHeader>
          <CardTitle>Selecionar Auditoria</CardTitle>
          <CardDescription>
            Escolha a execução para baixar o dossiê completo com severidades, evidências e remediações.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
          >
            {audits.length === 0 && <option value="">Nenhuma auditoria disponível</option>}
            {audits.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id} — Score {a.score}/100 ({a.total_findings} achados)
              </option>
            ))}
          </select>

          {selectedId && (
            <div className="flex flex-wrap gap-3">
              <a href={api.exportUrl(selectedId, "pdf")} target="_blank" rel="noreferrer">
                <Button className="glow-cyan">
                  <FileDown className="h-4 w-4" /> Baixar PDF
                </Button>
              </a>
              <a href={api.exportUrl(selectedId, "md")} target="_blank" rel="noreferrer">
                <Button variant="outline">
                  <FileText className="h-4 w-4" /> Baixar Markdown (.md)
                </Button>
              </a>
              <a href={api.exportUrl(selectedId, "json")} target="_blank" rel="noreferrer">
                <Button variant="outline">
                  <FileJson className="h-4 w-4" /> Baixar JSON
                </Button>
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      {detail && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Prévia Executiva — {detail.id}</CardTitle>
              <Badge className="bg-cyan-500/15 text-cyan-400 border-cyan-500/35 font-mono">
                Score {detail.score}/100
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="leading-relaxed">{detail.executive_summary}</p>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sevPreview}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="name" fontSize={12} />
                  <YAxis allowDecimals={false} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="qtd" name="Achados" radius={[5, 5, 0, 0]}>
                    {sevPreview.map((s, idx) => (
                      <Cell key={idx} fill={s.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="font-mono text-xs text-muted-foreground">
              Total de achados: {detail.findings.length} · CVEs correlacionadas:{" "}
              {detail.matched_cves.length} · Tool calls auditados: {detail.tool_calls.length}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
