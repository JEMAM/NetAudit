# Baseline de Segurança de Rede LAN (Referência CIS-like)

## 1. Descoberta de Hosts e Inventário
- Todos os ativos conectados à rede corporativa devem ser inventariados por MAC, IP e função (roteador, servidor, estação, IoT).
- Dispositivos desconhecidos devem ser investigados e segregados ou bloqueados por controle de acesso / reserva DHCP estática.

## 2. Portas Sensíveis e Protocolos em Texto Claro
- **Proibição de texto claro:** FTP (21) e Telnet (23) expõem credenciais em claro na LAN e devem ser substituídos por SFTP/SSH.
- **Restrição de administração/compartilhamento:** SMB (445), RDP (3389), VNC (5900), Winbox (8291) e RouterOS API (8728) não devem ficar acessíveis amplamente entre estações e dispositivos IoT.

## 3. Integridade da Camada 2 (ARP / DHCP)
- **IP Duplicado:** múltiplos MACs respondendo ao mesmo IP indicam conflito de configuração ou possível ataque ARP Spoofing / MITM.
- **DHCP Rogue:** um servidor DHCP não autorizado pode distribuir gateway/DNS maliciosos. Habilite `dhcp-snooping=yes` na bridge e marque apenas a porta confiável (`trusted=yes`).

## 4. Segmentação por VLANs
- Separe o tráfego em pelo menos 3 zonas:
  1. **LAN / Corporativa:** estações e impressoras confiáveis.
  2. **Servidores:** NAS, sistemas internos e serviços gerenciados.
  3. **IoT e Convidados:** câmeras IP, sensores e visitantes, com isolamento de cliente e bloqueio de origem para a LAN corporativa.
- Habilite `vlan-filtering=yes` na bridge MikroTik após validar as portas trunk/access.
