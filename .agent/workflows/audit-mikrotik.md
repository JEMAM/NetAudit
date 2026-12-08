---
description: Executa auditoria focada exclusivamente no roteador MikroTik RouterOS (v6/v7)
---

1. Confirme consentimento de uso autorizado e valide que o IP do roteador pertence ao escopo configurado.
2. Execute `netaudit-core mikrotik-collect --host <IP> --scope <CIDR>` em modo somente leitura.
3. Avalie as 24 regras de `rules/mikrotik.yaml` e correlacione CVEs em `rules/cves.yaml`.
4. Apresente os achados críticos e altos ordenados por severidade, sem aplicar alterações automaticamente.
