# Guia de Hardening MikroTik RouterOS (v6 / v7)

## 1. Gerenciamento Seguro e Identidade
- **Desative o usuário padrão `admin`:** crie um usuário nominal com grupo `full`, senha >= 14 caracteres (ou chave SSH Ed25519) e desative `admin` (`/user disable admin`). Nunca remova sem validar o novo acesso antes.
- **Política de senhas:** configure `/user settings set minimum-password-length=12 minimum-categories=3`.
- **Serviços IP (`/ip service`):** desabilite `telnet`, `ftp`, `www` (HTTP sem TLS) e `api` (sem TLS). Mantenha apenas `ssh`, `winbox` e `api-ssl`, restringindo o parâmetro `address=` exclusivamente à sub-rede de gerência (ex.: `192.168.88.0/24`).
- **Atualizações:** mantenha RouterOS v7 >= 7.16.x (ou v6 LTS >= 6.49.17) e atualize também o firmware RouterBOARD (`/system routerboard upgrade`).

## 2. Firewall Stateful e Proteção da WAN
- **Ordem correta na chain `input`:**
  1. Aceitar `established,related,untracked`
  2. Descartar `invalid`
  3. Aceitar tráfego de gerência apenas da interface-list `LAN` (ou VPN)
  4. Bloquear brute-force SSH/Winbox via `address-list`
  5. Bloquear porta 53 UDP/TCP vinda da WAN (`in-interface-list=WAN`)
  6. Regra final `action=drop in-interface-list=WAN` (ou `!LAN`).
- **FastTrack na chain `forward`:** `action=fasttrack-connection connection-state=established,related hw-offload=yes` antes das regras de aceitação/drop para acelerar o encaminhamento de pacotes sem sobrecarregar a CPU.
- **NAT/Port-Forward:** evite expor portas administrativas internas (RDP 3389, SMB 445, VNC 5900, Winbox 8291) via `dst-nat`. Prefira acesso via túnel WireGuard.

## 3. Superfície de Ataque L2/L3 e Serviços Ociosos
- **DNS:** se `allow-remote-requests=yes` estiver ativo para a LAN, bloqueie obrigatoriamente a porta 53 na interface WAN para evitar ataques de amplificação DNS.
- **UPnP, HTTP Proxy, SOCKS e Bandwidth-Test:** mantenha todos desabilitados em ambientes de produção.
- **Descoberta e MAC-Server:** restrinja `/ip neighbor discovery-settings`, `/tool mac-server` e `/tool mac-server mac-winbox` para `allowed-interface-list=LAN` e desative MAC-Ping.
- **SNMP:** desabilite ou use SNMPv3 com autenticação e criptografia; nunca utilize communities `public` ou `private`.

## 4. Auditoria Contínua, NTP, Logs e Rollback Seguro
- **NTP e Logs Remotos:** habilite `/system ntp client` e configure `/system logging action set remote` enviando eventos `critical,warning,error` para Syslog interno.
- **Backup e Rollback:** antes de qualquer alteração, execute `/export file=netaudit-pre-fix` e `/system backup save name=netaudit-pre-fix`. Em alterações arriscadas, utilize Safe Mode ou agende um `/system scheduler` de reversão automática em 5 minutos.
- **Scripts/Schedulers:** audite `/system script` e `/system scheduler` procurando chamadas `/tool fetch` ou URLs externas não autorizadas.
