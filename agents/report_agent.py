from __future__ import annotations

import json
from io import BytesIO
from typing import Any

from agno.agent import Agent
from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from agent_common import build_agent_kwargs, get_agno_db, make_ollama_model, run_structured_with_retry
from schemas.models import AuditDetail
from security import mask_data, mask_text


class ExecutiveSummaryOutput(BaseModel):
    executive_summary: str = Field(description="Resumo executivo em pt-BR (3 a 5 frases)")


def create_report_agent(
    model_id: str = "qwen2.5-coder:7b",
    ollama_host: str = "http://localhost:11434",
) -> Agent:
    def compute_score_breakdown(severity_counts: dict[str, int]) -> str:
        """Calcula penalidade por severidade sobre o score base 100."""
        weights = {"critical": 12, "high": 7, "medium": 3, "low": 1, "info": 0}
        penalty = sum(int(severity_counts.get(k, 0)) * w for k, w in weights.items())
        return json.dumps({"score": max(0, min(100, 100 - penalty)), "penalty": penalty})

    kwargs = build_agent_kwargs(
        name="report_agent",
        role="Especialista em consolidação executiva e geração de relatórios",
        model=make_ollama_model(model_id, ollama_host),
        instructions=[
            "Redija resumo executivo claro em pt-BR destacando score, riscos críticos e próximos passos.",
            "Nunca inclua senhas, communities SNMP ou segredos nos relatórios.",
        ],
        tools=[compute_score_breakdown],
        output_schema=ExecutiveSummaryOutput,
        db=get_agno_db(),
    )
    return Agent(**kwargs)


def synthesize_executive_summary(
    agent: Agent,
    score: int,
    severity_counts: dict[str, int],
    notes: list[str],
    use_llm: bool = True,
) -> str:
    crit = severity_counts.get("critical", 0)
    high = severity_counts.get("high", 0)
    med = severity_counts.get("medium", 0)
    fallback_text = (
        f"Score geral de segurança e performance: {score}/100. "
        f"Foram identificados {crit} achado(s) crítico(s), {high} alto(s) e {med} médio(s). "
        + (" ".join(notes[:2]) if notes else "Revise as recomendações priorizadas antes de aplicar alterações.")
    )
    if not use_llm:
        return fallback_text
    prompt = (
        f"Score: {score}/100 | Severidades: {json.dumps(severity_counts)}\n"
        f"Notas dos agentes: {json.dumps(notes[:4], ensure_ascii=False)}\n"
        "Escreva um resumo executivo conciso em pt-BR (3 a 4 frases)."
    )
    out = run_structured_with_retry(
        agent,
        prompt,
        ExecutiveSummaryOutput,
        ExecutiveSummaryOutput(executive_summary=fallback_text),
    )
    return mask_text(out.executive_summary)


def render_markdown_report(audit: AuditDetail) -> str:
    sev = audit.severity_counts
    lines = [
        f"# Relatório de Auditoria NetAudit — `{audit.id}`",
        "",
        f"- **Data:** {audit.created_at}",
        f"- **Perfil:** {audit.profile} ({'Modo Demo/Mock' if audit.mock_mode else 'Rede Real'})",
        f"- **Score Geral:** **{audit.score}/100**",
        f"- **Severidades:** Crítico={sev.get('critical',0)} | Alto={sev.get('high',0)} | Médio={sev.get('medium',0)} | Baixo={sev.get('low',0)} | Info={sev.get('info',0)}",
        "",
        "## Resumo Executivo",
        mask_text(audit.executive_summary),
        "",
        "## Achados Detalhados",
    ]
    for f in audit.findings:
        lines.extend(
            [
                f"### [{f.severity.upper()}] {f.rule_id} — {f.title}",
                f"- **Categoria:** {f.category} | **Status:** {f.status}",
                f"- **Evidência:** {mask_text(f.evidence)}",
                f"- **Recomendação:** {f.remediation}",
            ]
        )
        if f.routeros_commands:
            lines.append(f"- **Comandos RouterOS sugeridos:** `{' ; '.join(f.routeros_commands)}`")
        if f.cve_refs:
            lines.append(f"- **CVEs relacionadas:** {', '.join(f.cve_refs)}")
        lines.append("")
    if audit.matched_cves:
        lines.append("## CVEs Correlacionadas")
        for c in audit.matched_cves:
            lines.append(f"- **{c.id}** (CVSS {c.cvss} / {c.severity}): {c.summary}")
    return "\n".join(lines)


def render_json_report(audit: AuditDetail) -> str:
    return json.dumps(mask_data(audit.model_dump()), indent=2, ensure_ascii=False)


def render_pdf_report(audit: AuditDetail) -> bytes:
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, title=f"NetAudit - {audit.id}")
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "NetAuditTitle", parent=styles["Title"], fontSize=18, textColor=colors.HexColor("#0f172a")
    )
    h2_style = ParagraphStyle(
        "NetAuditH2", parent=styles["Heading2"], fontSize=13, textColor=colors.HexColor("#1e293b")
    )
    body = styles["BodyText"]

    story: list[Any] = [
        Paragraph("Relatório de Auditoria de Rede — NetAudit", title_style),
        Spacer(1, 8),
        Paragraph(
            f"<b>ID:</b> {audit.id} &nbsp;|&nbsp; <b>Data:</b> {audit.created_at[:19]} UTC &nbsp;|&nbsp; "
            f"<b>Score Geral:</b> {audit.score}/100",
            body,
        ),
        Spacer(1, 10),
        Paragraph("Resumo Executivo", h2_style),
        Paragraph(mask_text(audit.executive_summary), body),
        Spacer(1, 12),
        Paragraph("Distribuição por Severidade", h2_style),
    ]

    sev = audit.severity_counts
    sev_table = Table(
        [
            ["Crítico", "Alto", "Médio", "Baixo", "Info"],
            [
                str(sev.get("critical", 0)),
                str(sev.get("high", 0)),
                str(sev.get("medium", 0)),
                str(sev.get("low", 0)),
                str(sev.get("info", 0)),
            ],
        ],
        colWidths=[95, 95, 95, 95, 95],
    )
    sev_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.extend([sev_table, Spacer(1, 14), Paragraph("Achados Priorizados", h2_style)])

    if not audit.findings:
        story.append(Paragraph("Nenhuma vulnerabilidade ou má configuração encontrada.", body))
    else:
        for f in audit.findings[:35]:
            story.append(
                Paragraph(
                    f"<b>[{f.severity.upper()}] {f.rule_id}</b> — {f.title}<br/>"
                    f"<i>Evidência:</i> {mask_text(f.evidence)}<br/>"
                    f"<i>Correção:</i> {f.remediation}",
                    body,
                )
            )
            story.append(Spacer(1, 6))

    doc.build(story)
    return buf.getvalue()
