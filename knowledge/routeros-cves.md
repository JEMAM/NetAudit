# Catálogo Local de CVEs Relevantes (MikroTik RouterOS e Serviços LAN)

## CVE-2018-14847 (CVSS 9.1 — Crítico)
- **Produto:** MikroTik RouterOS < 6.42.1 (e séries v6 antigas).
- **Descrição:** Falha de directory traversal na porta Winbox (8291) que permite leitura do arquivo de usuários/senhas sem autenticação.
- **Mitigação:** Atualizar o RouterOS, trocar todas as senhas e bloquear a porta 8291 na interface WAN.

## CVE-2019-3977 (CVSS 7.5 — Alto)
- **Produto:** MikroTik RouterOS < 6.45.7.
- **Descrição:** Manipulação de cache DNS e pacotes de atualização por DNS/HTTP inseguros, permitindo injeção de scripts maliciosos.
- **Mitigação:** Atualizar para versão estável, auditar `/system script` e `/system scheduler` e bloquear DNS aberto na WAN.

## CVE-2023-30799 (CVSS 9.1 — Crítico)
- **Produto:** MikroTik RouterOS < 6.49.8 / < 7.10.2.
- **Descrição:** Escalação de privilégios via interface Winbox/HTTP permitindo que usuário autenticado obtenha privilégio máximo.
- **Mitigação:** Atualizar para RouterOS >= 7.16.x (ou 6.49.17 LTS), desabilitar conta `admin` padrão e restringir `/ip service` via `address=`.

## CVE-2023-32154 (CVSS 7.5 — Alto)
- **Produto:** MikroTik RouterOS < 6.49.8 / < 7.11.
- **Descrição:** Buffer overflow no tratamento de mensagens ICMPv6 Router Advertisement.
- **Mitigação:** Atualizar o RouterOS e filtrar pacotes ICMPv6 RA de interfaces não confiáveis.

## CVE-2024-54772 (CVSS 7.5 — Alto)
- **Produto:** MikroTik RouterOS < 6.49.17 / < 7.16.
- **Descrição:** Esgotamento de recursos e negação de serviço através de serviços de descoberta/gerência expostos.
- **Mitigação:** Atualizar o RouterOS e restringir descoberta/gerência à LAN.

## Serviços LAN de Alto Risco
- **CVE-2017-0144 (SMB 445, CVSS 8.1):** risco de propagação lateral caso SMBv1 esteja ativo ou porta 445 aberta entre VLANs.
- **CVE-2019-0708 (RDP 3389, CVSS 9.8):** exposição direta de RDP sem NLA e sem VPN expõe estações e servidores a execução remota ou brute-force.
