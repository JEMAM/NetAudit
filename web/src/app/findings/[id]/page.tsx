"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Wrench,
  AlertTriangle,
  Cpu,
} from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { api, FindingItem, getApiBase, RemediationPlan, SEVERITY_META } from "@/lib/api";
import { chatBrowserOllama, probeBrowserOllama } from "@/lib/ollama-browser";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, Badge, Input } from "@/components/ui/primitives";

const RISK_SCORE: Record<string, { score: number; color: string }> = {
  critical: { score: 95, color: "#ef4444" },
  high: { score: 78, color: "#f97316" },
  medium: { score: 54, color: "#eab308" },
  low: { score: 28, color: "#3b82f6" },
  info: { score: 10, color: "#64748b" },
};

export default function FindingDetailPage() {
  const params = useParams();
  const findingId = Number(params.id);

  const [finding, setFinding] = useState<FindingItem | null>(null);
  const [plan, setPlan] = useState<RemediationPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [applying, setApplying] = useState(false);
  const [execFeedback, setExecFeedback] = useState<string>("");
  const [error, setError] = useState<string>("");

  useEffect(() => {
    if (!findingId) return;
    api
      .getFinding(findingId)
      .then(setFinding)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [findingId]);

  async function handleGenerateScript() {
    if (!finding) return;
    setGenerating(true);
    setError("");
    try {
      const p = await api.generateRemediation(finding.audit_id, finding.id, true);
      if (!getApiBase()) {
        const bo = await probeBrowserOllama();
        if (bo.ok && bo.activeModel) {
          const aiNote = await chatBrowserOllama(
            bo.activeModel,
            "Explique em pt-BR em 2 frases objetivas por que a correção RouterOS abaixo é importante.",
            `Regra ${finding.rule_id} (${finding.title}): ${finding.remediation}`
          );
          if (aiNote) {
            p.explanation = `${aiNote} (Analisado localmente por ${bo.activeModel})`;
          }
        }
      }
      setPlan(p);
    } catch (e: any) {
      setError(e.message || "Falha ao gerar script.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleApply() {
    if (!plan) return;
    setApplying(true);
    setError("");
    try {
      const res = await api.applyRemediation(plan.id, confirmPhrase);
      setPlan(res.remediation);
      setFinding((prev) => (prev ? { ...prev, status: "remediated" } : prev));
      setConfirmOpen(false);
      setConfirmPhrase("");
      setExecFeedback(
        res.execution_report?.summary || "Correção aplicada após backup e validação."
      );
    } catch (e: any) {
      setError(e.message || "Falha ao aplicar remediação.");
    } finally {
      setApplying(false);
    }
  }

  async function handleRollback() {
    if (!plan) return;
    setApplying(true);
    setError("");
    try {
      const res = await api.rollbackRemediation(plan.id);
      setPlan(res.remediation);
      setFinding((prev) => (prev ? { ...prev, status: "rolled_back" } : prev));
      setExecFeedback("Rollback executado: estado anterior restaurado.");
    } catch (e: any) {
      setError(e.message || "Falha ao executar rollback.");
    } finally {
      setApplying(false);
    }
  }

  if (loading) {
    return (
      <div className="py-12 font-mono text-sm text-cyan-500 animate-pulse">
        Carregando detalhes do achado...
      </div>
    );
  }

  if (!finding) {
    return (
      <div className="space-y-4">
        <Link href="/">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" /> Voltar ao Dashboard
          </Button>
        </Link>
        <Alert className="border-red-500/40 text-red-500">
          {error || "Achado não encontrado."}
        </Alert>
      </div>
    );
  }

  const meta = SEVERITY_META[finding.severity] || SEVERITY_META.info;
  const risk = RISK_SCORE[finding.severity] || RISK_SCORE.info;
  const riskData = [
    { name: "Exposição", value: risk.score, color: risk.color },
    { name: "Margem", value: 100 - risk.score, color: "rgba(148,163,184,0.15)" },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3">
        <Link href="/">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" /> Voltar ao Dashboard
          </Button>
        </Link>
        <div className="flex items-center gap-2">
          <Badge className="font-mono bg-cyan-500/15 text-cyan-400 border-cyan-500/35">
            {finding.rule_id}
          </Badge>
          <Badge className={meta.badgeClass}>{meta.label}</Badge>
        </div>
      </div>

      <Card className="glow-cyan">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge className="bg-secondary text-secondary-foreground font-mono text-[10px]">
              {finding.category.toUpperCase()}
            </Badge>
            <Badge
              className={
                finding.status === "remediated"
                  ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30 font-mono text-[10px]"
                  : "bg-muted text-muted-foreground font-mono text-[10px]"
              }
            >
              STATUS: {finding.status.toUpperCase()}
            </Badge>
            {finding.cve_refs.map((cve) => (
              <Badge
                key={cve}
                className="bg-red-500/15 text-red-400 border-red-500/30 font-mono text-[10px]"
              >
                {cve}
              </Badge>
            ))}
          </div>
          <CardTitle className="text-xl">{finding.title}</CardTitle>
          <CardDescription className="text-sm">{finding.description}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-cyan-500/25 bg-[#0a0e18] text-slate-100 p-4 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
              Evidência Coletada (Segredos Mascarados)
            </div>
            <p className="font-mono text-xs leading-relaxed text-slate-200">
              {finding.evidence}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-500/25 bg-background/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-500 flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5" /> Análise IA & Impacto de Risco
              </span>
              <span className="font-mono text-xs font-bold" style={{ color: risk.color }}>
                {risk.score}/100 Risco
              </span>
            </div>
            <p className="text-sm leading-relaxed">
              {finding.ai_explanation || finding.remediation}
            </p>
            <div className="h-6 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[{ name: "Risco", exp: risk.score, rem: 100 - risk.score }]}
                  layout="vertical"
                >
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis type="category" dataKey="name" hide />
                  <Bar dataKey="exp" stackId="r" fill={risk.color} radius={[4, 0, 0, 4]} />
                  <Bar dataKey="rem" stackId="r" fill="rgba(148,163,184,0.15)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-2 flex flex-wrap items-center gap-3 pt-1">
            <Button onClick={handleGenerateScript} disabled={generating} className="glow-cyan">
              <Wrench className="h-4 w-4" />
              {generating ? "Gerando & Validando..." : "Gerar script"}
            </Button>
            {finding.routeros_commands.length === 0 && (
              <span className="text-xs text-muted-foreground">
                Este achado não possui comando automatizado; será gerado guia seguro de verificação.
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert className="border-red-500/40 bg-red-500/10 text-red-500">{error}</Alert>
      )}

      {execFeedback && (
        <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-500">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>{execFeedback}</span>
          </div>
        </Alert>
      )}

      {plan && (
        <Card className="border-cyan-500/40 glow-cyan">
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-cyan-500" /> Console de Remediação SecOps
              </CardTitle>
              <Badge
                className={
                  plan.allowlist_verified
                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40 font-mono"
                    : "bg-red-500/15 text-red-400 border-red-500/40 font-mono"
                }
              >
                <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                {plan.allowlist_verified
                  ? "Validado pela Allowlist"
                  : "Bloqueado pela Política"}
              </Badge>
            </div>
            <CardDescription>{plan.explanation}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="rounded-xl border border-cyan-500/20 bg-[#0a0e18] p-3.5 space-y-2">
                <div className="font-mono text-[10px] uppercase text-cyan-400">
                  1. Backup Obrigatório
                </div>
                <pre className="text-xs font-mono text-slate-200 overflow-x-auto whitespace-pre-wrap">
                  {plan.backup_commands.join("\n")}
                </pre>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-[#0a0e18] p-3.5 space-y-2">
                <div className="font-mono text-[10px] uppercase text-emerald-400">
                  2. Comandos RouterOS
                </div>
                <pre className="text-xs font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap">
                  {plan.commands.length > 0
                    ? plan.commands.join("\n")
                    : "# Revisão manual recomendada"}
                </pre>
              </div>

              <div className="rounded-xl border border-amber-500/25 bg-[#0a0e18] p-3.5 space-y-2">
                <div className="font-mono text-[10px] uppercase text-amber-400">
                  3. Rollback (Safe Mode)
                </div>
                <pre className="text-xs font-mono text-amber-300 overflow-x-auto whitespace-pre-wrap">
                  {plan.rollback_commands.join("\n")}
                </pre>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {plan.commands.length > 0 && plan.allowlist_verified && (
                <Button
                  variant="default"
                  className="glow-cyan"
                  onClick={() => setConfirmOpen(true)}
                  disabled={applying || plan.status === "applied"}
                >
                  <ShieldCheck className="h-4 w-4" />
                  {plan.status === "applied"
                    ? "Aplicado com Sucesso"
                    : "Aprovar e Aplicar no MikroTik"}
                </Button>
              )}

              {plan.status === "applied" && (
                <Button
                  variant="outline"
                  onClick={handleRollback}
                  disabled={applying}
                >
                  <RotateCcw className="h-4 w-4" /> Executar Rollback
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {confirmOpen && plan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/40 bg-card p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-500 font-bold">
              <AlertTriangle className="h-5 w-5" />
              <span>Confirmação Humana Obrigatória</span>
            </div>
            <p className="text-sm text-muted-foreground">
              O backup prévio será salvo e os {plan.commands.length} comando(s)
              allowlisted serão aplicados. Digite{" "}
              <span className="font-mono font-bold text-foreground">
                CONFIRMO APLICAR
              </span>
              :
            </p>
            <Input
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder="CONFIRMO APLICAR"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handleApply}
                disabled={
                  applying ||
                  confirmPhrase.trim().toUpperCase() !== "CONFIRMO APLICAR"
                }
              >
                {applying ? "Aplicando..." : "Confirmar Execução"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
