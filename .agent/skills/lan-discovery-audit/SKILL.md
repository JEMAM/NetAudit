---
name: lan-discovery-audit
description: Procedimento de descoberta de hosts na LAN, portas sensíveis, detecção de IP duplicado e DHCP rogue dentro do escopo autorizado.
---

# LAN Discovery & Audit

1. Valide o escopo permitido (`--scope <CIDR>`) antes de qualquer varredura.
2. Execute `netaudit-core lan-scan --scope <CIDR>` (ou `--mock` em demonstração).
3. Inspecione:
   - Hosts desconhecidos sem hostname/MAC inventariado.
   - Portas em texto claro (`21`, `23`) e sensíveis (`445`, `3389`, `5900`, `8291`, `8728`).
   - Conflitos de IP duplicado na tabela ARP (múltiplos MACs por IP).
   - Indícios de DHCP Rogue e falta de segmentação entre IoT, estações e servidores.
4. Use `scripts/run_lan_audit.py` para executar o scan com resumo compacto.
