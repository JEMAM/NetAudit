"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Copy, RefreshCw, Save, Server, Shield } from "lucide-react";
import { api, AuditConfig, getApiBase, HealthStatus, setCustomApiBase } from "@/lib/api";
import {
  BrowserOllamaStatus,
  getBrowserOllamaModel,
  getBrowserOllamaUrl,
  probeBrowserOllama,
  setBrowserOllamaModel,
  setBrowserOllamaUrl,
} from "@/lib/ollama-browser";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, Badge, Input } from "@/components/ui/primitives";

export default function ConfigPage() {
  const [cfg, setCfg] = useState<AuditConfig | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [scopeText, setScopeText] = useState("192.168.88.0/24");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [backendUrl, setBackendUrl] = useState("");
  const [browserOllama, setBrowserOllama] = useState<BrowserOllamaStatus | null>(null);
  const [browserOllamaUrl, setBrowserOllamaUrlState] = useState("http://127.0.0.1:11434");
  const [selectedBrowserModel, setSelectedBrowserModel] = useState("");
  const [copiedCors, setCopiedCors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function refreshModels(host?: string) {
    setRefreshingModels(true);
    try {
      const h = await api.health(host);
      setHealth(h);
      if (h.core_binary_path?.startsWith("vercel://")) {
        const bo = await probeBrowserOllama(browserOllamaUrl);
        setBrowserOllama(bo);
        if (bo.ok && bo.activeModel) {
          setSelectedBrowserModel(bo.activeModel);
          setBrowserOllamaModel(bo.activeModel);
        }
      }
      const llms = h.llm_models && h.llm_models.length > 0 ? h.llm_models : h.ollama_models;
      setCfg((prev) => {
        if (!prev) return prev;
        let nextModel = prev.ollama_model;
        if (llms.length > 0 && !llms.includes(prev.ollama_model)) {
          nextModel = h.active_model && llms.includes(h.active_model) ? h.active_model : llms[0];
        }
        let nextEmbed = prev.embed_model;
        const embeds = h.embed_models || [];
        if (embeds.length > 0 && !embeds.some((e) => e.startsWith(prev.embed_model.split(":")[0]))) {
          nextEmbed = embeds[0];
        }
        return { ...prev, ollama_model: nextModel, embed_model: nextEmbed };
      });
    } catch {
      // ignore
    } finally {
      setRefreshingModels(false);
    }
  }

  useEffect(() => {
    setBackendUrl(getApiBase());
    setBrowserOllamaUrlState(getBrowserOllamaUrl());
    setSelectedBrowserModel(getBrowserOllamaModel());
    api
      .getConfig()
      .then((c) => {
        setCfg(c);
        setScopeText(c.allowed_scope.join(", "));
        refreshModels(c.ollama_host);
      })
      .catch(() => {
        setApiError("Não foi possível conectar à API local (http://127.0.0.1:8000). Verifique se o backend FastAPI está em execução.");
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!cfg) return;
    setSaving(true);
    setMsg(null);
    try {
      const scopeList = scopeText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await api.updateConfig({
        allowed_scope: scopeList,
        mikrotik_host: cfg.mikrotik_host,
        mikrotik_port: Number(cfg.mikrotik_port),
        mikrotik_transport: cfg.mikrotik_transport,
        mikrotik_username: cfg.mikrotik_username,
        mikrotik_password: password || null,
        ollama_host: cfg.ollama_host,
        ollama_model: cfg.ollama_model,
        embed_model: cfg.embed_model,
        mock_mode: cfg.mock_mode,
      });
      setCfg(updated);
      setPassword("");
      setMsg({
        type: "ok",
        text: "Configuração salva com validação estrita de escopo.",
      });
    } catch (err: any) {
      setMsg({ type: "err", text: err.message || "Erro ao salvar." });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="py-12 text-muted-foreground">Carregando configuração...</div>;
  }

  if (!cfg) {
    return (
      <Alert className="border-red-500/40 bg-red-500/10 text-red-500 max-w-2xl">
        {apiError || "API local indisponível."}
      </Alert>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Configuração de Rede & IA Local</h1>
        <p className="text-sm text-muted-foreground">
          Defina o escopo autorizado, conexão MikroTik (somente leitura por padrão) e parâmetros do Ollama local.
        </p>
      </div>

      {health && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" /> Status dos Serviços & Modo de Execução
            </CardTitle>
            <CardDescription>
              Na Vercel o aplicativo roda automaticamente em Cloud Mode. Para coletar dados de uma rede privada real, conecte a um agente local.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-muted-foreground">Motor de Auditoria</div>
                <Badge className="mt-1 bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                  {health.core_binary_path?.startsWith("vercel://")
                    ? "Cloud Engine (Vercel)"
                    : health.core_binary_ok
                    ? "Rust Local OK"
                    : "Indisponível"}
                </Badge>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Motor IA</div>
                <Badge
                  className={
                    health.ollama_ok
                      ? "mt-1 bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                      : "mt-1 bg-amber-500/15 text-amber-500 border-amber-500/30"
                  }
                >
                  {health.ollama_ok ? health.active_model || "Conectado" : "Offline (fallback ativo)"}
                </Badge>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Modelos Detectados</div>
                <div className="mt-1 font-mono text-xs truncate">
                  {health.ollama_models.length > 0
                    ? health.ollama_models.join(", ")
                    : "Nenhum modelo listado"}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 items-end pt-2 border-t border-cyan-500/15">
              <div className="flex-1 space-y-1 w-full">
                <label className="text-xs font-medium">
                  URL do Agente (vazio = Nuvem Vercel / ou http://127.0.0.1:8000 para agente local)
                </label>
                <Input
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  placeholder="Vazio = Nuvem Vercel (ou http://127.0.0.1:8000)"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCustomApiBase(backendUrl);
                  window.location.reload();
                }}
              >
                Aplicar Endpoint
              </Button>
            </div>

            {health.core_binary_path?.startsWith("vercel://") && (
              <div className="rounded-xl border border-cyan-500/25 bg-background/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">
                      Conexão Direta com Ollama Local (Navegador → PC do Cliente)
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Permite usar seus modelos locais direto pela URL da Vercel sem instalar Python/Rust.
                    </p>
                  </div>
                  <Badge
                    className={
                      browserOllama?.ok
                        ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                        : "bg-amber-500/15 text-amber-500 border-amber-500/30"
                    }
                  >
                    {browserOllama?.ok
                      ? `Conectado (${browserOllama.llmModels.length} LLM)`
                      : "Não detectado / CORS bloqueado"}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">URL do Ollama Local</label>
                    <Input
                      value={browserOllamaUrl}
                      onChange={(e) => {
                        setBrowserOllamaUrlState(e.target.value);
                        setBrowserOllamaUrl(e.target.value);
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Modelo Local Selecionado</label>
                    {browserOllama?.ok && browserOllama.llmModels.length > 0 ? (
                      <select
                        value={selectedBrowserModel || browserOllama.activeModel}
                        onChange={(e) => {
                          setSelectedBrowserModel(e.target.value);
                          setBrowserOllamaModel(e.target.value);
                        }}
                        className="h-9 w-full rounded-md border bg-background px-2.5 text-sm font-mono"
                      >
                        {browserOllama.llmModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        value={selectedBrowserModel}
                        onChange={(e) => {
                          setSelectedBrowserModel(e.target.value);
                          setBrowserOllamaModel(e.target.value);
                        }}
                        placeholder="ex: qwen2.5-coder:7b"
                      />
                    )}
                  </div>
                </div>

                {!browserOllama?.ok && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-2 text-xs">
                    <div className="font-medium text-amber-500">
                      Se o Ollama já estiver rodando no seu PC, libere o CORS uma única vez no PowerShell e reinicie o Ollama:
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded bg-[#0a0e18] px-3 py-2 font-mono text-[11px] text-slate-200">
                      <span className="truncate">
                        setx OLLAMA_ORIGINS &quot;https://net-audit-btpb.vercel.app,http://localhost:3000&quot;
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(
                            'setx OLLAMA_ORIGINS "https://net-audit-btpb.vercel.app,http://localhost:3000"'
                          );
                          setCopiedCors(true);
                          setTimeout(() => setCopiedCors(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 text-cyan-400 shrink-0"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {copiedCors ? "Copiado!" : "Copiar"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" /> Escopo Autorizado & MikroTik
            </CardTitle>
            <CardDescription>
              Qualquer IP fora das sub-redes listadas é bloqueado pelo Rust e pela API.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-medium">Sub-redes / IPs Permitidos (CIDR separados por vírgula)</label>
              <Input
                value={scopeText}
                onChange={(e) => setScopeText(e.target.value)}
                placeholder="192.168.88.0/24, 10.0.0.0/24"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">IP do Roteador MikroTik</label>
              <Input
                value={cfg.mikrotik_host}
                onChange={(e) => setCfg({ ...cfg, mikrotik_host: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Porta / Transporte</label>
              <div className="flex gap-2">
                <select
                  value={cfg.mikrotik_transport}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      mikrotik_transport: e.target.value as AuditConfig["mikrotik_transport"],
                      mikrotik_port:
                        e.target.value === "ssh"
                          ? 22
                          : e.target.value === "api"
                          ? 8728
                          : 8729,
                    })
                  }
                  className="h-9 rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="api-tls">API-TLS (8729)</option>
                  <option value="api">API (8728)</option>
                  <option value="ssh">SSH (22)</option>
                </select>
                <Input
                  type="number"
                  value={cfg.mikrotik_port}
                  onChange={(e) => setCfg({ ...cfg, mikrotik_port: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Usuário RouterOS</label>
              <Input
                value={cfg.mikrotik_username}
                onChange={(e) => setCfg({ ...cfg, mikrotik_username: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">
                Senha RouterOS (nunca salva em log/prompt)
              </label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={cfg.mikrotik_password_masked || "Opcional em Modo Demo"}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Modelo Local (Ollama) & Modo Demonstração</CardTitle>
              <CardDescription>
                Escolha entre os modelos instalados localmente no Ollama. Nenhum dado sai da máquina.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={refreshingModels}
              onClick={() => refreshModels(cfg.ollama_host)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingModels ? "animate-spin" : ""}`} />
              Atualizar Modelos
            </Button>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Endpoint Ollama</label>
              <Input
                value={cfg.ollama_host}
                onChange={(e) => setCfg({ ...cfg, ollama_host: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Modelo LLM Local</label>
                {health?.ollama_ok && (
                  <span className="font-mono text-[10px] text-emerald-500">
                    {(health.llm_models?.length ?? health.ollama_models.length)} modelo(s) detectado(s)
                  </span>
                )}
              </div>
              {health?.ollama_ok && (health.llm_models?.length || health.ollama_models.length) > 0 ? (
                <select
                  value={cfg.ollama_model}
                  onChange={(e) => setCfg({ ...cfg, ollama_model: e.target.value })}
                  className="h-9 w-full rounded-md border bg-background px-2.5 text-sm font-mono"
                >
                  {Array.from(
                    new Set([
                      ...(health.llm_models && health.llm_models.length > 0
                        ? health.llm_models
                        : health.ollama_models),
                      cfg.ollama_model,
                    ])
                  ).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={cfg.ollama_model}
                  onChange={(e) => setCfg({ ...cfg, ollama_model: e.target.value })}
                />
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Modelo de Embeddings (RAG)</label>
              {health?.ollama_ok && health.ollama_models.length > 0 ? (
                <select
                  value={cfg.embed_model}
                  onChange={(e) => setCfg({ ...cfg, embed_model: e.target.value })}
                  className="h-9 w-full rounded-md border bg-background px-2.5 text-sm font-mono"
                >
                  {Array.from(
                    new Set([
                      ...(health.embed_models && health.embed_models.length > 0
                        ? health.embed_models
                        : health.ollama_models),
                      cfg.embed_model,
                    ])
                  ).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={cfg.embed_model}
                  onChange={(e) => setCfg({ ...cfg, embed_model: e.target.value })}
                />
              )}
            </div>
            <div className="flex items-center gap-3 pt-5">
              <input
                id="mock_mode"
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={cfg.mock_mode}
                onChange={(e) => setCfg({ ...cfg, mock_mode: e.target.checked })}
              />
              <label htmlFor="mock_mode" className="text-sm font-medium cursor-pointer">
                Ativar Modo Demo / Mock por padrão (sem hardware real)
              </label>
            </div>
          </CardContent>
        </Card>

        {msg && (
          <Alert
            className={
              msg.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                : "border-red-500/40 bg-red-500/10 text-red-500"
            }
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              <span>{msg.text}</span>
            </div>
          </Alert>
        )}

        <Button type="submit" disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? "Salvando..." : "Salvar Configuração"}
        </Button>
      </form>
    </div>
  );
}
