---
name: wifi-audit
description: Análise de segurança Wi-Fi (WEP/WPA/WPA2/WPA3), WPS, canais ortogonais 2.4 GHz, largura de canal e rede de convidados.
---

# Wi-Fi Security & Channel Audit

1. Colete os SSIDs e BSSIDs da plataforma via `netaudit-core wifi-scan` (Windows `netsh`, Linux `nmcli`/`iw`, macOS `airport`).
2. Verifique:
   - Criptografia fraca (`Open`, `WEP`, `WPA-TKIP`) → recomendar `WPA2-AES` ou `WPA3-SAE`.
   - `WPS` ativo → desabilitar (`wps-mode=disabled`).
   - Canais em 2.4 GHz fora de `1`, `6`, `11` ou largura `40 MHz` em 2.4 GHz.
   - Ausência de isolamento de clientes e de rede separada para visitantes.
3. Utilize `scripts/analyze_wifi_channels.py` para identificar sobreposição em 2.4 GHz.
