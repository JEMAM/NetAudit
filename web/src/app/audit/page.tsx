"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  SkipForward,
  AlertCircle,
  ArrowRight,
  Terminal,
  Radio,
} from "lucide-react";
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
import { api, getApiBase } from "@/lib/api";
import { chatBrowserOllama, probeBrowserOllama } from "@/lib/ollama-browser";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge, Progress } from "@/components/ui/primitives";

const AGENTS = [
  { id: "orchestrator", name: "Orquestrador", desc: "Planejamento e consolidação" },
  { id: "lan_agent", name: "Agente LAN", desc: "Descoberta ARP/TCP e portas" },
  { id: "wifi_agent", name: "Agente Wi-Fi", desc: "Criptografia, WPS e canais" },
  { id: "mikrotik_agent", name: "Agente MikroTik", desc: "RouterOS (somente leitura)" },
  { id: "performance_agent", name: "Agente Performance", desc: "Latência, DNS, MTU e QoS" },
  { id: "vuln_agent", name: "Agente CVEs/Regras", desc: "Regras YAML e CVSS" },
  { id: "remediation_agent", name: "Agente Remediação", desc: "Allowlist e rollback" },
  { id: "report_agent", name: "Agente Relatório", desc: "Score 0–100 e síntese" },
];

interface AgentState {
  status: string;
  message: string;
}

export default function AuditRunPage() {
  const [profile, setProfile] = useState("full");
  const [mockMode, setMockMode] = useState(true);
  const [mockProfile, setMockProfile] = useState<"default" | "hardened">("default");
  const [useLlm, setUseLlm] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [auditId, setAuditId] = useState<string | null>(null);
  const [agentStates, setAgentStates] = useState<Record<string, AgentState>>({});
  const [logs, setLogs] = useState<Array<{ agent: string; message: string; status: string; ts: string }>>([]);
  const [toolCalls, setToolCalls] = useState<Array<{ tool_name: string; duration_ms: number; ok: boolean }>>([]);
  const [error, setError] = useState("");
  const [finalScore, setFinalScore] = useState<number | null>(null);

  const stageProgressData = useMemo(() => {
    return AGENTS.map((ag) => {
      const st = agentStates[ag.id]?.status || "pending";
      const val = st === "completed" ? 100 : st === "running" ? 55 : st === "skipped" ? 100 : 10;
      const fill =
        st === "completed"
          ? "#10b981"
          : st === "running"
          ? "#06b6d4"
          : st === "error"
          ? "#ef4444"
          : "#334155";
      return {
        name: ag.name.replace("Agente ", ""),
        progresso: val,
        fill,
      };
    });
  }, [agentStates]);

  async function handleStart() {
    setRunning(true);
    setError("");
    setProgress(0);
    setFinalScore(null);
    setAgentStates({});
    setLogs([]);
    setToolCalls([]);

    try {
      const res = await api.startAudit({
        profile,
        mock_mode: mockMode,
        mock_profile: mockProfile,
        use_llm: useLlm,
      });
      setAuditId(res.audit_id);

      const es = new EventSource(`${getApiBase()}/api/audits/${res.audit_id}/stream`);
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          setProgress(data.progress ?? 0);
          setAgentStates((prev) => ({
            ...prev,
            [data.agent]: { status: data.status, message: data.message },
          }));
          setLogs((prev) => [
            ...prev,
            {
              agent: data.agent,
              message: data.message,
              status: data.status,
              ts: new Date().toLocaleTimeString("pt-BR"),
            },
          ]);

          if (data.agent === "orchestrator" && data.status === "completed") {
            if (typeof data.score === "number") setFinalScore(data.score);
            setRunning(false);
            es.close();
            api
              .getAudit(res.audit_id)
              .then(async (d) => {
                setToolCalls(d.tool_calls || []);
                if (!getApiBase() && useLlm) {
                  const bo = await probeBrowserOllama();
                  if (bo.ok && bo.activeModel) {
                    const top = d.findings
                      .slice(0, 5)
                      .map((f) => `${f.rule_id} (${f.severity}): ${f.title}`)
                      .join("; ");
                    const aiText = await chatBrowserOllama(
                      bo.activeModel,
                      "Você é um auditor de segurança MikroTik/LAN. Responda em pt-BR em no máximo 2 frases curtas.",
                      `Score: ${d.score}/100. Principais achados: ${top || "Nenhum"}. Resuma a prioridade.`
                    );
                    if (aiText) {
                      setLogs((prev) => [
                        ...prev,
                        {
                          agent: `ollama_local (${bo.activeModel})`,
                          message: aiText,
                          status: "completed",
                          ts: new Date().toLocaleTimeString("pt-BR"),
                        },
                      ]);
                    }
                  }
                }
              })
              .catch(() => {});
          } else if (data.agent === "orchestrator" && data.status === "error") {
            setError(data.message || "Falha durante a auditoria.");
            setRunning(false);
            es.close();
          }
        } catch {
          // ignore
        }
      };
      es.onerror = () => {
        setRunning(false);
        es.close();
      };
    } catch (e: any) {
      setError(e.message || "Não foi possível iniciar a auditoria.");
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-cyan-500/20 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              Executar Auditoria — Pipeline Multiagente
            </h1>
            <Badge className="bg-cyan-500/15 text-cyan-500 border-cyan-500/35 font-mono">
              <Radio className="h-3 w-3 mr-1" /> SSE Tempo Real
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Orquestração Agno (Team coordinate) com coleta determinística Rust e interpretação local via Ollama.
          </p>
        </div>
      </div>

      <Card className="glow-cyan">
        <CardHeader>
          <CardTitle>Parâmetros da Execução</CardTitle>
          <CardDescription>
            Operação 100% somente leitura dentro das sub-redes autorizadas.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Perfil de Auditoria</label>
            <select
              value={profile}
              onChange={(e) => setProfile(e.target.value)}
              disabled={running}
              className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="full">Completa (LAN + Wi-Fi + MikroTik + Perf)</option>
              <option value="mikrotik">Somente MikroTik RouterOS</option>
              <option value="lan_wifi">Somente LAN + Wi-Fi</option>
              <option value="performance">Somente Performance</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Modo de Coleta</label>
            <select
              value={mockMode ? `mock-${mockProfile}` : "real"}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "real") {
                  setMockMode(false);
                } else {
                  setMockMode(true);
                  setMockProfile(v === "mock-hardened" ? "hardened" : "default");
                }
              }}
              disabled={running}
              className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="mock-default">Modo Demo (MikroTik Vulnerável)</option>
              <option value="mock-hardened">Modo Demo (Ambiente Hardened)</option>
              <option value="real">Rede Real (Escopo Autorizado)</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm h-9 cursor-pointer">
            <input
              type="checkbox"
              checked={useLlm}
              onChange={(e) => setUseLlm(e.target.checked)}
              disabled={running}
              className="h-4 w-4 accent-cyan-500"
            />
            <span>Interpretação IA (Ollama local)</span>
          </label>

          <Button onClick={handleStart} disabled={running} className="w-full glow-cyan">
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Auditando...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" /> Iniciar Auditoria
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {(running || progress > 0 || auditId) && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle>Pipeline dos 8 Agentes Especialistas</CardTitle>
                <CardDescription className="font-mono">
                  AUDIT_ID: {auditId || "..."} · {progress}% CONCLUÍDO
                </CardDescription>
              </div>
              {finalScore !== null && (
                <div className="flex items-center gap-3">
                  <Badge className="text-sm px-3 py-1 bg-cyan-500/15 text-cyan-400 border-cyan-500/40 font-mono">
                    Score Final: {finalScore}/100
                  </Badge>
                  <Link href="/">
                    <Button size="sm" className="glow-emerald">
                      Ver Dashboard <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-5">
              <Progress value={progress} />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {AGENTS.map((ag) => {
                  const st = agentStates[ag.id];
                  const status = st?.status || "pending";
                  return (
                    <div
                      key={ag.id}
                      className={`rounded-xl border p-3.5 space-y-1.5 transition-all ${
                        status === "completed"
                          ? "border-emerald-500/40 bg-emerald-500/5"
                          : status === "running"
                          ? "border-cyan-500/60 bg-cyan-500/10 glow-cyan"
                          : "border-cyan-500/15 bg-background/40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-sm flex items-center gap-1.5">
                          <Bot className="h-3.5 w-3.5 text-cyan-500" /> {ag.name}
                        </span>
                        {status === "completed" && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        )}
                        {status === "running" && (
                          <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                        )}
                        {status === "skipped" && (
                          <SkipForward className="h-4 w-4 text-muted-foreground" />
                        )}
                        {status === "error" && (
                          <AlertCircle className="h-4 w-4 text-red-500" />
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {st?.message || ag.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              {error && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-500">
                  {error}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>
                  {toolCalls.length > 0
                    ? "Latência de Tool Calls (Motor Rust)"
                    : "Progresso por Agente (%)"}
                </CardTitle>
                <CardDescription>
                  {toolCalls.length > 0
                    ? "Duração medida em ms por chamada CLI"
                    : "Status visual em tempo real dos especialistas"}
                </CardDescription>
              </CardHeader>
              <CardContent className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  {toolCalls.length > 0 ? (
                    <BarChart data={toolCalls}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis dataKey="tool_name" fontSize={10} />
                      <YAxis fontSize={11} unit="ms" />
                      <Tooltip />
                      <Bar dataKey="duration_ms" name="Duração (ms)" fill="#06b6d4" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  ) : (
                    <BarChart data={stageProgressData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis type="number" domain={[0, 100]} fontSize={10} />
                      <YAxis type="category" dataKey="name" width={88} fontSize={10} />
                      <Tooltip />
                      <Bar dataKey="progresso" radius={[0, 4, 4, 0]}>
                        {stageProgressData.map((s, idx) => (
                          <Cell key={idx} fill={s.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-cyan-500" /> Console SOC ao Vivo (SSE)
                  </CardTitle>
                  <CardDescription>Stream de eventos estruturados em tempo real</CardDescription>
                </div>
                <Badge className="font-mono text-[10px] bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                  LIVE STREAM
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="rounded-xl border border-cyan-500/20 bg-[#0a0e18] text-slate-200 p-3.5 h-56 overflow-y-auto font-mono text-xs space-y-1.5">
                  {logs.map((l, i) => (
                    <div key={i} className="flex gap-2 leading-relaxed">
                      <span className="text-slate-500 shrink-0">{l.ts}</span>
                      <span className="text-cyan-400 font-semibold shrink-0">
                        [{l.agent}]
                      </span>
                      <span className="text-slate-300">{l.message}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
