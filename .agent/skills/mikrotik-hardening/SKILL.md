---
name: mikrotik-hardening
description: Checklist e comandos seguros de hardening para roteadores MikroTik RouterOS v6/v7 com backup, allowlist e rollback.
---

# MikroTik Hardening

Use esta skill para auditar e propor correções seguras em equipamentos MikroTik RouterOS (v6/v7).

## Checklist Essencial
1. Verificar versão do RouterOS (`>= 7.16.0` ou `>= 6.49.17 LTS`) e firmware RouterBOARD.
2. Desativar conta padrão `admin` após criar usuário nominal com política de senha forte (`minimum-password-length=12`).
3. Desabilitar serviços em texto claro (`telnet`, `ftp`, `www`, `api`) e restringir `address=` em `ssh`, `winbox` e `api-ssl`.
4. Validar firewall `input` (aceitar `established,related`, dropar `invalid`, dropar DNS/gerência na WAN, regra final `drop in-interface-list=WAN`) e `fasttrack-connection` na `forward`.
5. Desativar `upnp`, `proxy`, `socks`, `bandwidth-server`, `snmp` com community padrão e restringir MAC-Server / Neighbor Discovery à interface-list `LAN`.
6. Garantir NTP ativo, logging remoto e backup recente.

## Segurança Obrigatória
- Sempre opere em **somente leitura por padrão**.
- Antes de sugerir aplicação, valide comandos com `scripts/validate_ros_script.py` ou `netaudit-core validate-commands`.
- Exija backup (`/export` + `/system backup save`), confirmação humana explícita e rollback pronto.
