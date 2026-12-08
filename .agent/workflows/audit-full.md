---
description: Executa auditoria completa (LAN, Wi-Fi, MikroTik, CVEs e Performance) usando netaudit-core e agentes Agno
---

1. Verifique se o aviso de uso autorizado foi aceito em `GET /api/consent`.
2. Valide o escopo autorizado e a conectividade local do `netaudit-core` e do Ollama (`qwen2.5-coder:7b`).
3. Execute a coleta completa em modo somente leitura:
   - `lan-scan` dentro das sub-redes permitidas
   - `wifi-scan` na plataforma atual
   - `mikrotik-collect` (ou `--mock` no modo demonstração)
   - `perf-test` contra gateway e DNS
4. Avalie as regras determinísticas em `rules/*.yaml` com `evaluate-rules`.
5. Consolide os achados com os agentes Agno (`TeamMode.coordinate`), calcule o score 0–100 e gere o relatório final em JSON/Markdown/PDF.
