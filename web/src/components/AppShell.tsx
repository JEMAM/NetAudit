"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  LayoutDashboard,
  Play,
  Settings,
  History,
  FileDown,
  ShieldCheck,
  Sun,
  Moon,
  Cpu,
  Menu,
  X,
  Lock,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api, HealthStatus } from "@/lib/api";
import { BrowserOllamaStatus, probeBrowserOllama } from "@/lib/ollama-browser";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { ConsentGateModal } from "@/components/ConsentGateModal";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/audit", label: "Executar Auditoria", icon: Play },
  { href: "/config", label: "Configuração", icon: Settings },
  { href: "/history", label: "Histórico & Comparação", icon: History },
  { href: "/reports", label: "Exportar Relatórios", icon: FileDown },
  { href: "/manual", label: "Manual do Usuário", icon: BookOpen },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [browserOllama, setBrowserOllama] = useState<BrowserOllamaStatus | null>(null);

  useEffect(() => {
    setMounted(true);
    api
      .health()
      .then((h) => {
        setHealth(h);
        if (h.core_binary_path?.startsWith("vercel://")) {
          probeBrowserOllama().then(setBrowserOllama).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen flex flex-col md:flex-row cyber-grid-bg">
      <ConsentGateModal />

      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between border-b border-cyan-500/20 px-4 py-3 glass-panel sticky top-0 z-30">
        <div className="flex items-center gap-2 font-bold">
          <div className="rounded-lg bg-cyan-500/15 border border-cyan-500/40 p-1.5 text-cyan-400 glow-cyan">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <span className="text-cyan-500 dark:text-cyan-300">NetAudit</span>
            <span className="ml-2 font-mono text-[10px] text-muted-foreground">SECOPS</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {mounted && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Alternar tema"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={cn(
          "w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-cyan-500/20 glass-panel flex flex-col justify-between p-4 md:sticky md:top-0 md:h-screen z-20",
          mobileOpen ? "block" : "hidden md:flex"
        )}
      >
        <div className="space-y-6">
          <div className="hidden md:flex items-center justify-between px-1 pt-1">
            <Link href="/" className="flex items-center gap-2.5 font-bold text-lg">
              <div className="rounded-lg bg-cyan-500/15 border border-cyan-500/40 p-2 text-cyan-500 dark:text-cyan-400 glow-cyan">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <span className="tracking-tight text-cyan-600 dark:text-cyan-300">NetAudit</span>
                <p className="font-mono text-[10px] font-medium tracking-wider text-muted-foreground">
                  SECOPS · NOC v2.4
                </p>
              </div>
            </Link>
            {mounted && (
              <Button
                variant="ghost"
                size="icon"
                title="Alternar tema claro/escuro"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            )}
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/" || pathname.startsWith("/findings")
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-r-lg px-3 py-2.5 text-sm font-medium transition-all border-l-2",
                    active
                      ? "border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-semibold glow-cyan"
                      : "border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-6 rounded-xl border border-cyan-500/25 bg-background/50 p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-cyan-500" /> Status Motor Local
            </span>
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>

          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-mono text-[11px]">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  health?.core_binary_ok ? "bg-emerald-500" : "bg-red-500"
                )}
              />
              Motor Rust
            </span>
            <Badge
              className={
                health?.core_binary_ok
                  ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30 font-mono text-[10px]"
                  : "bg-red-500/15 text-red-500 border-red-500/30 font-mono text-[10px]"
              }
            >
              {health?.core_binary_ok ? "OK" : "OFF"}
            </Badge>
          </div>

          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-mono text-[11px]">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  (browserOllama?.ok || health?.ollama_ok) ? "bg-emerald-500" : "bg-amber-500"
                )}
              />
              Ollama IA
            </span>
            <Badge
              className={
                (browserOllama?.ok || health?.ollama_ok)
                  ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30 font-mono text-[10px]"
                  : "bg-amber-500/15 text-amber-500 border-amber-500/30 font-mono text-[10px]"
              }
            >
              {browserOllama?.ok && browserOllama.activeModel
                ? browserOllama.activeModel.split(":")[0]
                : health?.ollama_ok
                ? (health.active_model || health.configured_model).split(":")[0]
                : "Fallback"}
            </Badge>
          </div>

          <div className="pt-1 border-t border-cyan-500/15 flex items-center gap-1.5 font-mono text-[10px] text-cyan-600 dark:text-cyan-400">
            <Lock className="h-3 w-3 shrink-0" />
            <span>100% Local · Somente Leitura</span>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 md:p-7 max-w-[1440px] w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
