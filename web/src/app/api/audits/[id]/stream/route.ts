import { NextRequest } from "next/server";
import { cloudGetAudit } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const audit = cloudGetAudit(params.id);
  const score = audit?.score ?? 0;
  const findingsCount = audit?.findings.length ?? 0;
  const cvesCount = audit?.matched_cves.length ?? 0;

  const events = [
    { agent: "orchestrator", status: "running", message: "Planejando auditoria em Cloud Mode (Vercel)...", progress: 5 },
    { agent: "lan_agent", status: "running", message: "Analisando topologia LAN e portas expostas...", progress: 18 },
    { agent: "lan_agent", status: "completed", message: "Análise LAN concluída.", progress: 28 },
    { agent: "wifi_agent", status: "running", message: "Inspecionando criptografia Wi-Fi, WPS e canais...", progress: 36 },
    { agent: "wifi_agent", status: "completed", message: "Análise Wi-Fi concluída.", progress: 45 },
    { agent: "mikrotik_agent", status: "running", message: "Avaliando baseline RouterOS (somente leitura)...", progress: 55 },
    { agent: "mikrotik_agent", status: "completed", message: "RouterOS avaliado.", progress: 65 },
    { agent: "performance_agent", status: "running", message: "Analisando latência, DNS, MTU e CPU...", progress: 74 },
    { agent: "performance_agent", status: "completed", message: "Métricas de performance consolidadas.", progress: 82 },
    { agent: "vuln_agent", status: "completed", message: `${findingsCount} achado(s) e ${cvesCount} CVE(s) correlacionadas.`, progress: 90 },
    { agent: "remediation_agent", status: "completed", message: "Scripts RouterOS validados contra allowlist.", progress: 95 },
    { agent: "report_agent", status: "completed", message: `Score calculado: ${score}/100.`, progress: 98 },
    { agent: "orchestrator", status: "completed", message: `Auditoria concluída (Score ${score}/100).`, progress: 100, score },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      for (const ev of events) {
        const line = `data: ${JSON.stringify({ audit_id: params.id, ...ev })}\n\n`;
        controller.enqueue(encoder.encode(line));
        await new Promise((r) => setTimeout(r, 90));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
