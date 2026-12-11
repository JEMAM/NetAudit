import { NextRequest, NextResponse } from "next/server";
import { cloudBuildMinimalPdf, cloudGetAudit } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const audit = cloudGetAudit(params.id);
  if (!audit) {
    return NextResponse.json({ detail: "Auditoria não encontrada." }, { status: 404 });
  }
  const format = req.nextUrl.searchParams.get("format") || "json";

  if (format === "md") {
    const lines = [
      `# Relatório NetAudit (Cloud) — ${audit.id}`,
      "",
      `- **Score Geral:** ${audit.score}/100`,
      `- **Data:** ${audit.created_at}`,
      "",
      "## Resumo Executivo",
      audit.executive_summary,
      "",
      "## Achados",
      ...audit.findings.map(
        (f) => `- **[${f.severity.toUpperCase()}] ${f.rule_id}** — ${f.title}: ${f.remediation}`
      ),
    ].join("\n");
    return new Response(lines, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="netaudit-${audit.id}.md"`,
      },
    });
  }

  if (format === "pdf") {
    const pdfBytes = cloudBuildMinimalPdf(audit);
    return new Response(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="netaudit-${audit.id}.pdf"`,
      },
    });
  }

  return NextResponse.json(audit, {
    headers: {
      "Content-Disposition": `attachment; filename="netaudit-${audit.id}.json"`,
    },
  });
}
