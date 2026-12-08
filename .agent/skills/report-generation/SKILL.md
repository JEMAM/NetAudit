---
name: report-generation
description: Cálculo do score 0–100 ponderado por severidade e geração de relatórios sanitizados em JSON, Markdown e PDF.
---

# Report Generation & Scoring

1. Cálculo de score determinístico (piso 0, teto 100):
   - Crítico: `-12` pts
   - Alto: `-7` pts
   - Médio: `-3` pts
   - Baixo: `-1` pt
   - Info: `0` pt
2. Aplique mascaramento de segredos (`mask_data` / `mask_text`) antes de gravar ou exportar qualquer relatório.
3. Exportação suportada via `GET /api/audits/{id}/export?format=json|md|pdf` (PDF via ReportLab).
4. Use `scripts/calculate_score.py` para simular pontuações rapidamente.
