"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  Copy,
  HelpCircle,
  LayoutDashboard,
  Lock,
  Play,
  Router,
  Settings,
  ShieldAlert,
  Terminal,
  History,
  FileDown,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, Badge } from "@/components/ui/primitives";

type TabId = "inicio" | "telas" | "mikrotik" | "cli" | "seguranca";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "inicio", label: "Início Rápido" },
  { id: "telas", label: "Telas & Gráficos" },
  { id: "mikrotik", label: "MikroTik Real" },
  { id: "cli", label: "CLI netaudit-core" },
  { id: "seguranca", label: "Segurança & FAQ" },
];

function CodeSnippet({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="rounded-xl border border-cyan-500/20 bg-[#0a0e18] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-cyan-500/15 bg-slate-900/70">
        <span className="font-mono text-[11px] text-cyan-400">{title}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:bg-cyan-500/15 hover:text-cyan-300 transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" /> Copiado
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> Copiar
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
        {code}
      </pre>
    </div>
  );
}

export default function ManualPage() {
  const [activeTab, setActiveTab] = useState<TabId>("inicio");

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-cyan-500/20 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <BookOpen className="h-6 w-6 text-cyan-500" />
              Manual do Usuário — NetAudit
            </h1>
            <Badge className="bg-cyan-500/15 text-cyan-500 border-cyan-500/35 font-mono">
              100% Local · Somente Leitura
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Guia operacional completo para auditorias LAN, Wi-Fi, MikroTik RouterOS (v6/v7) e remediação supervisionada.
          </p>
        </div>
        <Link href="/audit">
          <Button size="sm" className="glow-cyan">
            <Play className="h-4 w-4" /> Ir para Auditoria
          </Button>
        </Link>
      </div>

      {/* Authorized Use Banner */}
      <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-500" />
          <div className="text-xs sm:text-sm leading-relaxed">
            <strong>Aviso de Uso Autorizado:</strong> O NetAudit executa descoberta de rede, varredura de portas, inspeção Wi-Fi e coleta RouterOS. Utilize <strong>exclusivamente em redes próprias ou com autorização formal explícita</strong>. Qualquer IP fora do escopo configurado é bloqueado automaticamente.
          </div>
        </div>
      </Alert>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={activeTab === t.id ? "default" : "outline"}
            className={activeTab === t.id ? "glow-cyan" : ""}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {/* Tab 1: Início Rápido */}
      {activeTab === "inicio" && (
        <div className="space-y-4">
          <Card className="glow-cyan">
            <CardHeader>
              <CardTitle>1. Modelos Locais (Ollama) & Arquitetura</CardTitle>
              <CardDescription>
                Nenhum dado sai da máquina: LLM e embeddings executam localmente via Ollama.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-cyan-500/20 bg-background/50 p-3 space-y-1">
                  <div className="font-mono text-cyan-500 font-semibold">Core Rust (`netaudit-core`)</div>
                  <p className="text-muted-foreground">
                    Varredura ARP/TCP, leitura Wi-Fi multiplataforma, API/SSH RouterOS, ping/DNS e avaliação YAML determinística.
                  </p>
                </div>
                <div className="rounded-lg border border-cyan-500/20 bg-background/50 p-3 space-y-1">
                  <div className="font-mono text-emerald-500 font-semibold">Agentes Agno + FastAPI</div>
                  <p className="text-muted-foreground">
                    Time de 8 agentes especialistas em modo coordinate com RAG local (LanceDB) e streaming SSE em tempo real.
                  </p>
                </div>
                <div className="rounded-lg border border-cyan-500/20 bg-background/50 p-3 space-y-1">
                  <div className="font-mono text-blue-400 font-semibold">Frontend & SQLite</div>
                  <p className="text-muted-foreground">
                    Dashboard Cyber-NOC com 7 gráficos Recharts, histórico comparativo e exportação PDF/Markdown/JSON.
                  </p>
                </div>
              </div>

              <CodeSnippet
                title="Baixar modelos locais no Ollama"
                code={`ollama pull qwen2.5-coder:7b\nollama pull nomic-embed-text`}
              />

              <CodeSnippet
                title="Liberar CORS para usar o Ollama Local com a versão na nuvem (Vercel)"
                code={`setx OLLAMA_ORIGINS "https://net-audit-btpb.vercel.app,http://localhost:3000"`}
              />
              <p className="text-xs text-muted-foreground">
                Após rodar o comando acima no PowerShell, reinicie o Ollama e, no navegador (Chrome/Edge), clique em <strong>Permitir</strong> caso apareça a solicitação de <em>Acesso à rede local (loopback)</em> para <span className="font-mono">net-audit-btpb.vercel.app</span>.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>2. Inicialização dos Serviços Locais</CardTitle>
              <CardDescription>
                Execute em dois terminais a partir da raiz do projeto (`NetAudit/`).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <CodeSnippet
                title="Terminal 1 — API FastAPI (porta 8000)"
                code={`cd agents\n$env:PYTHONPATH = "."\n.\\.venv\\Scripts\\uvicorn.exe api.main:app --host 127.0.0.1 --port 8000`}
              />
              <CodeSnippet
                title="Terminal 2 — Frontend Next.js (porta 3000)"
                code={`cd web\nnpm run build\nnpm run start -- -p 3000`}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>3. Primeiro Teste em Modo Demo (Sem Hardware Real)</CardTitle>
              <CardDescription>
                Fluxo recomendado para validar todo o sistema em menos de 1 minuto.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>1. Confirme o modal inicial de <strong>Aviso de Uso Autorizado</strong>.</p>
              <p>2. Acesse <strong>Executar Auditoria</strong>, selecione <em>Modo Demo (MikroTik Vulnerável)</em> e clique em <strong>Iniciar Auditoria</strong>.</p>
              <p>3. Acompanhe o pipeline SSE dos 8 agentes chegar a 100% e clique em <strong>Ver Dashboard</strong>.</p>
              <p>4. Clique em qualquer achado crítico (ex.: <span className="font-mono text-cyan-500">MTK-006</span>) e teste <strong>Gerar script</strong> para ver o backup, allowlist e rollback.</p>
              <p>5. Execute uma segunda auditoria em <em>Modo Demo (Ambiente Hardened)</em> e compare as duas em <strong>Histórico & Comparação</strong>.</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 2: Telas & Gráficos */}
      {activeTab === "telas" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <LayoutDashboard className="h-4 w-4 text-cyan-500" /> Dashboard (/)
                  </span>
                  <Link href="/" className="text-xs text-cyan-500 hover:underline inline-flex items-center gap-1">
                    Abrir <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground space-y-2 leading-relaxed">
                <p>Exibe o <strong>Score de Postura (0–100)</strong>, cards clicáveis de severidade, faixa de telemetria ao vivo, <strong>6 painéis gráficos Recharts</strong>, CVEs correlacionadas e tabela filtrável de achados.</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li><strong>Radar 5-Eixos:</strong> saúde normalizada por domínio (MikroTik, LAN, Wi-Fi, Performance, CVEs).</li>
                  <li><strong>Categoria × Severidade & Donut:</strong> concentração e proporção dos riscos.</li>
                  <li><strong>Telemetria Latência/DNS, Sinal Wi-Fi e Inventário LAN:</strong> identifica gargalos e portas expostas.</li>
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Play className="h-4 w-4 text-cyan-500" /> Executar Auditoria (/audit)
                  </span>
                  <Link href="/audit" className="text-xs text-cyan-500 hover:underline inline-flex items-center gap-1">
                    Abrir <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground space-y-2 leading-relaxed">
                <p>Permite escolher o perfil (<em>Completa</em>, <em>MikroTik</em>, <em>LAN + Wi-Fi</em> ou <em>Performance</em>), alternar entre <em>Modo Demo</em> e <em>Rede Real</em> e ativar/desativar a interpretação pelo Ollama local.</p>
                <p>Mostra em tempo real (SSE) o estado dos 8 agentes, gráfico de latência das chamadas ao motor Rust e console SOC ao vivo.</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Settings className="h-4 w-4 text-cyan-500" /> Configuração (/config)
                  </span>
                  <Link href="/config" className="text-xs text-cyan-500 hover:underline inline-flex items-center gap-1">
                    Abrir <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground space-y-2 leading-relaxed">
                <p>Define sub-redes autorizadas (CIDR), IP/porta/transporte do MikroTik (<span className="font-mono">API-TLS 8729</span>, <span className="font-mono">API 8728</span>, <span className="font-mono">SSH 22</span>), endpoint Ollama e verificação instantânea de saúde dos serviços locais.</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <History className="h-4 w-4 text-cyan-500" /> Histórico & Relatórios
                  </span>
                  <Link href="/history" className="text-xs text-cyan-500 hover:underline inline-flex items-center gap-1">
                    Abrir <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground space-y-2 leading-relaxed">
                <p><strong>Histórico (/history):</strong> gráfico de área com evolução do score e comparativo lado a lado (Base A vs Comparada B) com delta de pontos e achados resolvidos.</p>
                <p><strong>Exportar Relatórios (/reports):</strong> download sanitizado em <strong>PDF</strong>, <strong>Markdown (.md)</strong> e <strong>JSON</strong>.</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Como o Score (0–100) é Calculado</CardTitle>
              <CardDescription>
                Cálculo determinístico executado no crate Rust `checks` a partir da pontuação base 100.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center text-xs">
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3">
                <div className="font-bold text-red-400">Crítico</div>
                <div className="font-mono text-lg font-extrabold mt-1">-12 pts</div>
              </div>
              <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3">
                <div className="font-bold text-orange-400">Alto</div>
                <div className="font-mono text-lg font-extrabold mt-1">-7 pts</div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="font-bold text-amber-400">Médio</div>
                <div className="font-mono text-lg font-extrabold mt-1">-3 pts</div>
              </div>
              <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3">
                <div className="font-bold text-blue-400">Baixo</div>
                <div className="font-mono text-lg font-extrabold mt-1">-1 pt</div>
              </div>
              <div className="rounded-lg border border-slate-500/30 bg-slate-500/10 p-3">
                <div className="font-bold text-slate-400">Info</div>
                <div className="font-mono text-lg font-extrabold mt-1">0 pt</div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 3: MikroTik Real */}
      {activeTab === "mikrotik" && (
        <div className="space-y-4">
          <Card className="glow-cyan">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Router className="h-4 w-4 text-cyan-500" /> Preparando um Roteador MikroTik Real
              </CardTitle>
              <CardDescription>
                Boas práticas antes de conectar o NetAudit ao equipamento em produção.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>1. Crie um grupo e usuário dedicado com permissões mínimas de leitura na LAN de gerência:</p>
              <CodeSnippet
                title="Comandos RouterOS — Usuário dedicado somente leitura"
                code={`/user group add name=netaudit-ro policy=read,api,ssh,sensitive,!write,!policy,!password\n/user add name=netaudit group=netaudit-ro password="SUA-SENHA-LONGA-E-FORTE" address=192.168.88.0/24`}
              />
              <p>2. Defina as credenciais via variáveis de ambiente antes de subir o backend FastAPI (nunca grave senhas em arquivos versionados):</p>
              <CodeSnippet
                title="PowerShell — Variáveis de ambiente seguras"
                code={`$env:NETAUDIT_ROS_USER = "netaudit"\n$env:NETAUDIT_ROS_PASS = "SUA-SENHA-LONGA-E-FORTE"`}
              />
              <p>3. Ao aprovar qualquer correção pela interface (<strong>Detalhe do Achado → Gerar script</strong>), o NetAudit executa backup prévio (<span className="font-mono">/export</span> + <span className="font-mono">/system backup save</span>), valida contra a allowlist, exige digitar <span className="font-mono font-bold text-foreground">CONFIRMO APLICAR</span> e disponibiliza o botão de <strong>Rollback</strong>.</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 4: CLI */}
      {activeTab === "cli" && (
        <Card className="glow-cyan">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-cyan-500" /> Referência CLI — `netaudit-core`
            </CardTitle>
            <CardDescription>
              Todos os subcomandos retornam o envelope JSON padrão {`{ ok, data, error, duration_ms }`}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <CodeSnippet
              title="Descoberta LAN (Modo Demo e Real)"
              code={`.\\core\\target\\release\\netaudit-core.exe lan-scan --scope 192.168.88.0/24 --mock\n.\\core\\target\\release\\netaudit-core.exe lan-scan --scope 192.168.88.0/24`}
            />
            <CodeSnippet
              title="Coleta Wi-Fi e MikroTik (Somente Leitura)"
              code={`.\\core\\target\\release\\netaudit-core.exe wifi-scan --mock\n.\\core\\target\\release\\netaudit-core.exe mikrotik-collect --host 192.168.88.1 --scope 192.168.88.0/24 --mock`}
            />
            <CodeSnippet
              title="Teste de Performance e Validação Allowlist"
              code={`.\\core\\target\\release\\netaudit-core.exe perf-test --gateway 192.168.88.1 --scope 192.168.88.0/24 --mock\n.\\core\\target\\release\\netaudit-core.exe validate-commands --commands-file .\\script.rsc`}
            />
          </CardContent>
        </Card>
      )}

      {/* Tab 5: Segurança & FAQ */}
      {activeTab === "seguranca" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-500" /> Guardrails de Segurança Obrigatórios
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-muted-foreground">
              <div className="rounded-lg border border-emerald-500/25 bg-background/50 p-3 space-y-1">
                <div className="font-semibold text-foreground">Validação de Escopo CIDR</div>
                <p>Qualquer IP fora das sub-redes autorizadas em Configuração é rejeitado pelo Rust e pelo Python.</p>
              </div>
              <div className="rounded-lg border border-emerald-500/25 bg-background/50 p-3 space-y-1">
                <div className="font-semibold text-foreground">Denylist RouterOS Rígida</div>
                <p>Comandos como <span className="font-mono">/system reset-configuration</span>, <span className="font-mono">/user remove</span>, <span className="font-mono">/tool fetch</span> e encadeamentos (<span className="font-mono">;</span>, <span className="font-mono">&&</span>) são sempre bloqueados.</p>
              </div>
              <div className="rounded-lg border border-emerald-500/25 bg-background/50 p-3 space-y-1">
                <div className="font-semibold text-foreground">Mascaramento de Segredos</div>
                <p>Senhas, communities SNMP e tokens são substituídos por <span className="font-mono">***MASKED***</span> antes de logs, prompts ao LLM e relatórios.</p>
              </div>
              <div className="rounded-lg border border-emerald-500/25 bg-background/50 p-3 space-y-1">
                <div className="font-semibold text-foreground">Zero Exploração Ativa</div>
                <p>Apenas checagens passivas/não destrutivas com rate limit e timeouts configurados.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-cyan-500" /> Solução de Problemas (FAQ)
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-cyan-500/15 text-xs">
              <div className="py-3 space-y-1">
                <div className="font-semibold text-foreground">Ollama aparece como &quot;Fallback&quot; na barra lateral</div>
                <p className="text-muted-foreground">Certifique-se de que o Ollama está em execução e que os modelos <span className="font-mono">qwen2.5-coder:7b</span> e <span className="font-mono">nomic-embed-text</span> foram baixados. Mesmo em fallback, toda a detecção determinística continua operando.</p>
              </div>
              <div className="py-3 space-y-1">
                <div className="font-semibold text-foreground">Erro &quot;Alvo fora do escopo autorizado&quot;</div>
                <p className="text-muted-foreground">Verifique em <strong>Configuração</strong> se o IP do roteador MikroTik pertence a uma das sub-redes CIDR autorizadas.</p>
              </div>
              <div className="py-3 space-y-1">
                <div className="font-semibold text-foreground">Como reiniciar o histórico SQLite e consentimento</div>
                <p className="text-muted-foreground">Pare o servidor FastAPI, remova o arquivo <span className="font-mono">data/netaudit.db</span> e inicie o backend novamente.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
