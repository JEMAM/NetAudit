---
name: vuln-correlation
description: Correlação determinística de versão do RouterOS e portas/serviços LAN com CVEs conhecidas em rules/cves.yaml e severidade CVSS.
---

# Vulnerability & CVE Correlation

1. Consulte o catálogo local `rules/cves.yaml` e `knowledge/routeros-cves.md`.
2. Correlacione:
   - Versão do RouterOS v6/v7 com CVEs críticas/altas (ex.: `CVE-2018-14847`, `CVE-2023-30799`, `CVE-2023-32154`).
   - Portas sensíveis na LAN (`445`, `3389`) com riscos conhecidos (`CVE-2017-0144`, `CVE-2019-0708`).
3. Nunca invente CVEs fora do catálogo validado. Use `scripts/correlate_cves.py` para consulta rápida por versão.
