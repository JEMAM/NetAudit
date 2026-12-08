---
description: Gera plano de correção RouterOS validado por allowlist, com backup e rollback, exigindo aprovação humana
---

1. Selecione os achados abertos da auditoria desejada.
2. Gere o script de remediação via `remediation_agent` ou `POST /api/audits/{id}/findings/{finding_id}/remediation`.
3. Valide todos os comandos com `netaudit-core validate-commands` (allowlist/denylist).
4. Exiba obrigatoriamente ao usuário:
   - Comandos de backup (`/export` + `/system backup save`)
   - Comandos RouterOS propostos
   - Comandos de rollback automático
5. Aplique somente após confirmação explícita do usuário (`CONFIRMO APLICAR`), verificando o estado após execução.
