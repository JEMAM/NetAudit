"use client";

import React, { useEffect, useState } from "react";
import { ShieldAlert, CheckCircle2 } from "lucide-react";
import { api, ConsentStatus } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";

export function ConsentGateModal({
  onAccepted,
}: {
  onAccepted?: () => void;
}) {
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [checked, setChecked] = useState(false);
  const [operatorName, setOperatorName] = useState("Administrador Local");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getConsent()
      .then(setConsent)
      .catch(() => {
        // Keep closed if API is starting up; retry in 2s
        setTimeout(() => {
          api.getConsent().then(setConsent).catch(() => {});
        }, 2000);
      });
  }, []);

  if (!consent || consent.accepted) {
    return null;
  }

  async function handleConfirm() {
    if (!checked) return;
    setSubmitting(true);
    setError("");
    try {
      const updated = await api.acceptConsent(operatorName);
      setConsent(updated);
      onAccepted?.();
    } catch (e: any) {
      setError(e.message || "Falha ao registrar confirmação.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-amber-500/15 p-2.5 text-amber-500">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold">
              Aviso de Uso Autorizado — NetAudit
            </h2>
            <p className="text-xs text-muted-foreground">
              Confirmação obrigatória na primeira execução
            </p>
          </div>
        </div>

        <div className="rounded-lg border bg-muted/50 p-4 text-sm leading-relaxed">
          {consent.disclaimer}
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Responsável pela operação
          </label>
          <Input
            value={operatorName}
            onChange={(e) => setOperatorName(e.target.value)}
            placeholder="Nome do operador ou equipe"
          />
        </div>

        <label className="flex items-start gap-2.5 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-primary"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          <span>
            Declaro que possuo autorização explícita para auditar a rede local,
            Wi-Fi e equipamentos MikroTik configurados no escopo.
          </span>
        </label>

        {error && (
          <p className="text-xs text-red-500 font-medium">{error}</p>
        )}

        <div className="flex justify-end pt-2">
          <Button
            onClick={handleConfirm}
            disabled={!checked || submitting}
            className="w-full sm:w-auto"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? "Registrando..." : "Confirmar Uso Autorizado"}
          </Button>
        </div>
      </div>
    </div>
  );
}
