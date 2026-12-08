# Otimização de Wi-Fi e Performance / QoS em Redes Locais

## 1. Segurança e Rádio Wi-Fi
- **Criptografia:** utilize exclusivamente **WPA3-SAE** ou **WPA2-PSK com AES/CCMP**. Elimine WEP, Open e WPA-TKIP.
- **WPS:** desative o WPS em todos os rádios (`wps-mode=disabled`), pois o PIN é vulnerável ao ataque Pixie Dust.
- **Planejamento de Canais (2.4 GHz):** utilize apenas os canais ortogonais **1, 6 e 11** com largura de **20 MHz**. Evite 40 MHz em 2.4 GHz para não gerar interferência severa.
- **Faixa 5 GHz:** prefira 5 GHz com largura de 40 ou 80 MHz para clientes modernos, mantendo 2.4 GHz para alcance e IoT.
- **Isolamento e Rede de Convidados:** configure um SSID separado para convidados com `default-forwarding=no` (Client Isolation) e VLAN dedicada sem rota para a LAN interna.

## 2. Diagnóstico de Performance, Latência e Bufferbloat
- **Gateway (< 10 ms) e Internet:** jitter elevado para o gateway aponta para interferência Wi-Fi, cabeamento degradado ou sobrecarga de CPU no roteador.
- **DNS (< 80 ms):** ative cache DNS no RouterOS (`cache-size=4096KiB`) com upstreams de baixa latência (`1.1.1.1`, `9.9.9.9`).
- **MTU / MSS Clamping:** em conexões PPPoE (MTU 1492/1480) ou VPNs, adicione regra `mangle` com `action=change-mss new-mss=clamp-to-pmtu` para evitar fragmentação silenciosa.
- **QoS / CAKE / fq_codel:** para eliminar bufferbloat sob carga de upload/download, configure fila `fq-codel` ou `cake` dimensionada para ~90–95% da banda real contratada.
- **Conntrack e CPU:** acompanhe `/ip firewall connection tracking` e ative **FastTrack** para reduzir drasticamente o consumo de CPU no RouterOS.
