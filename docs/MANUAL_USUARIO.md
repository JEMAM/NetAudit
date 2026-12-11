# Manual do Usuário — NetAudit

> **AVISO DE USO AUTORIZADO:** O **NetAudit** realiza descoberta de hosts na LAN, varredura de portas, inspeção de redes Wi-Fi, coleta de configurações MikroTik RouterOS e medições de performance. Seu uso é restrito **exclusivamente a redes próprias ou mediante autorização formal explícita do proprietário**. Na primeira execução, o sistema bloqueia qualquer auditoria até que o operador confirme este aviso.

---

## 1. Apresentação e Visão Geral

O **NetAudit** é uma plataforma 100% local de auditoria automatizada de redes **LAN**, **Wi-Fi** e roteadores **MikroTik (RouterOS v6/v7)**. Nenhum dado da sua rede, topologia ou configuração é enviado para APIs externas.

Principais capacidades:
- **Coleta e detecção determinística** via binário nativo em Rust (`netaudit-core`) e motor de regras YAML (`rules/*.yaml`).
- **Orquestração multiagente local** com **Agno** (`TeamMode.coordinate`) usando **Ollama** (`qwen2.5-coder:7b` + embeddings `nomic-embed-text`) para explicar riscos, correlacionar CVEs e gerar scripts seguros.
- **Modo somente leitura por padrão** no MikroTik, exigindo backup prévio, validação por allowlist, plano de rollback e confirmação humana explícita antes de aplicar qualquer mudança.
- **Modo Demo/Mock integrado** para testar todo o fluxo completo sem precisar de hardware MikroTik físico.

---

## 2. Requisitos e Instalação

### 2.1 Pré-requisitos
- **Ollama** instalado e em execução em `http://localhost:11434`
- **Rust / Cargo** (para compilar `core/`)
- **Python 3.11–3.13** (recomendado **3.12** via `uv`)
- **Node.js 18+** e **npm** (para o frontend `web/`)

### 2.2 Baixar os Modelos Locais no Ollama
```bash
ollama pull qwen2.5-coder:7b
ollama pull nomic-embed-text
```

### 2.2.1 Usar o NetAudit na Nuvem (Vercel) com o Ollama Local
Se você acessar o NetAudit hospedado na nuvem (`https://net-audit-btpb.vercel.app`) e quiser que ele utilize as LLMs instaladas localmente no seu PC (`http://127.0.0.1:11434`), faça estes dois passos uma única vez:
1. Libere o CORS no Ollama pelo PowerShell e reinicie o aplicativo do Ollama:
   ```powershell
   setx OLLAMA_ORIGINS "https://net-audit-btpb.vercel.app,http://localhost:3000"
   ```
2. No navegador (Chrome/Edge), ao abrir a página **Configuração**, clique em **Permitir** quando o navegador solicitar permissão de **Acesso à rede local / loopback** para o site `net-audit-btpb.vercel.app` (ou ative em *Configurações do site → Acesso à rede local → Permitir*).

### 2.3 Compilar o Core Rust (`netaudit-core`)
```powershell
cd core
cargo test
cargo build --release
```
O executável será gerado em `core/target/release/netaudit-core.exe` (Windows) ou `core/target/release/netaudit-core` (Linux/macOS).

### 2.4 Instalar a Camada Python (Agno + FastAPI)
```powershell
cd agents
uv venv --python 3.12
uv pip install --python .\.venv\Scripts\python.exe -e ".[dev]"
```

### 2.5 Instalar e Compilar o Frontend Next.js
```powershell
cd web
npm install
npm run build
```

### 2.6 Alternativa via Docker Compose
Também é possível subir a API e o frontend via contêineres apontando para o Ollama do host (`http://host.docker.internal:11434`):
```bash
docker compose up --build
```

---

## 3. Como Iniciar a Aplicação

Abra **dois terminais** na raiz do repositório (`NetAudit/`):

**Terminal 1 — Backend FastAPI (porta 8000):**
```powershell
cd agents
$env:PYTHONPATH = "."
.\.venv\Scripts\uvicorn.exe api.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend Next.js (porta 3000):**
```powershell
cd web
npm run start -- -p 3000
```

Em seguida, acesse **[http://localhost:3000](http://localhost:3000)** no navegador.

---

## 4. Guia Passo a Passo das Telas

### 4.1 Primeiro Acesso — Aviso de Uso Autorizado
Ao abrir o NetAudit pela primeira vez, será exibido o modal bloqueante **Aviso de Uso Autorizado — NetAudit**:
1. Informe o nome do **Responsável pela operação** (ex.: `Administrador Local`).
2. Marque a caixa declarando que possui autorização explícita para auditar o escopo configurado.
3. Clique em **Confirmar Uso Autorizado**.

O aceite é persistido no banco SQLite local (`data/netaudit.db`). Sem esse aceite, a API rejeita novas auditorias (`HTTP 403`).

---

### 4.2 Configuração (`/config`)
Antes de auditar uma rede real, acesse **Configuração** no menu lateral:

- **Status dos Serviços Locais:** mostra em tempo real se o binário `netaudit-core` está operacional, se o Ollama local está conectado e quais modelos estão disponíveis.
- **Sub-redes / IPs Permitidos (Escopo):** informe os CIDRs autorizados separados por vírgula (ex.: `192.168.88.0/24, 10.0.0.0/24`). Qualquer alvo fora desta lista será bloqueado pelo Rust e pelo Python.
- **Conexão MikroTik:**
  - **IP do Roteador MikroTik:** deve estar contido no escopo configurado.
  - **Porta / Transporte:** escolha entre `API-TLS (8729)` (recomendado), `API (8728)` ou `SSH (22)`.
  - **Usuário e Senha RouterOS:** a senha nunca é gravada em logs, prompts de IA ou relatórios (é mascarada como `***MASKED***`). Para ambiente real, recomenda-se usar variáveis de ambiente (`NETAUDIT_ROS_USER` / `NETAUDIT_ROS_PASS`) ou o keyring do sistema operacional.
- **Modelo Local (Ollama) & Modo Demonstração:** configure o endpoint (`http://localhost:11434`), modelo LLM (`qwen2.5-coder:7b`), embeddings (`nomic-embed-text`) e se o **Modo Demo/Mock** vem ativo por padrão.

---

### 4.3 Executar Auditoria (`/audit`)
Nesta tela você dispara auditorias e acompanha os **8 agentes Agno** em tempo real via **SSE (Server-Sent Events)**:

1. **Perfil de Auditoria:**
   - `Completa (LAN + Wi-Fi + MikroTik + Perf)`
   - `Somente MikroTik RouterOS`
   - `Somente LAN + Wi-Fi`
   - `Somente Performance`
2. **Modo de Coleta:**
   - `Modo Demo (MikroTik Vulnerável)`: simula uma rede com falhas críticas (RouterOS desatualizado, serviços em texto claro, DNS aberto, IP duplicado, WPS ativo, CPU alta) para demonstração e testes.
   - `Modo Demo (Ambiente Hardened)`: simula o mesmo ambiente após correções aplicadas (Score `100/100`), ideal para testar a tela de comparação histórica.
   - `Rede Real (Escopo Autorizado)`: executa coleta real dentro das sub-redes configuradas.
3. **Interpretação IA (Ollama local):** quando marcada, cada especialista do Agno enriquece o resumo e as explicações usando `qwen2.5-coder:7b` com fallback automático caso o Ollama esteja offline.
4. Clique em **Iniciar Auditoria** e acompanhe:
   - Barra de progresso global (`0–100%`) e cards individuais dos 8 agentes (`Orquestrador`, `Agente LAN`, `Agente Wi-Fi`, `Agente MikroTik`, `Agente Performance`, `Agente CVEs/Regras`, `Agente Remediação`, `Agente Relatório`).
   - Gráfico de **Progresso / Latência de Tool Calls (ms)** do motor Rust.
   - **Console SOC ao Vivo (SSE)** com o registro cronológico de cada etapa.

Ao chegar a `100%`, clique em **Ver Dashboard**.

---

### 4.4 Dashboard de Segurança & Rede (`/`)
O Dashboard apresenta o panorama consolidado da última auditoria:

1. **Score de Postura (0–100):** gauge radial com classificação (`POSTURA SAUDÁVEL`, `ATENÇÃO MODERADA` ou `EXPOSIÇÃO CRÍTICA`) e **Resumo Executivo IA**.
   - **Cálculo determinístico do score:** parte de `100` pontos e aplica penalidades por achado: **Crítico `-12`**, **Alto `-7`**, **Médio `-3`**, **Baixo `-1`**, **Info `0`** (mínimo `0`).
2. **Cards de Severidade:** contagens clicáveis (`Crítico`, `Alto`, `Médio`, `Baixo`, `Info`) que filtram a tabela de achados abaixo.
3. **Faixa de Telemetria ao Vivo:** exibe `Latência GW`, `DNS Médio`, `CPU / RAM`, `Conntrack / MTU` e total de `CVEs Ativas`.
4. **Painel de 6 Gráficos Tecnológicos (Recharts):**
   - **Postura por Domínio (Radar 5 eixos):** compara a saúde de `MikroTik`, `LAN`, `Wi-Fi`, `Performance` e `CVEs`.
   - **Categoria × Severidade (Barras empilhadas):** mostra onde se concentram os riscos por camada.
   - **Distribuição de Severidades (Donut):** proporção visual dos riscos.
   - **Telemetria de Latência & DNS:** compara latência/jitter até o gateway e internet com o tempo de resposta DNS (ms).
   - **Sinal & Segurança Wi-Fi:** força de sinal (`%`) por SSID, destacando em vermelho redes com criptografia fraca (`Open`/`WEP`/`WPA-TKIP`) e exibindo canal e status de `WPS`.
   - **Inventário LAN & Portas:** número de portas expostas por host descoberto, diferenciando hosts conhecidos de desconhecidos.
5. **CVEs Correlacionadas & Achados Priorizados:** lista de CVEs aplicáveis com pontuação **CVSS** e tabela filtrável por texto, categoria e severidade.

---

### 4.5 Detalhe do Achado & Remediação Segura (`/findings/[id]`)
Ao clicar em qualquer achado na tabela do Dashboard:

1. Inspecione a **Evidência Coletada** (com segredos mascarados), a **Análise IA & Impacto de Risco**, CVEs relacionadas e a recomendação técnica.
2. Clique em **Gerar script** para acionar o `remediation_agent` e o validador de allowlist.
3. O **Console de Remediação SecOps** exibirá 3 blocos distintos:
   - **1. Backup Obrigatório:** `/export file=netaudit-pre-fix` e `/system backup save name=netaudit-pre-fix`.
   - **2. Comandos RouterOS:** comandos sugeridos acompanhados do selo verde **Validado pela Allowlist**.
   - **3. Rollback (Safe Mode):** comandos para reverter a alteração caso algo saia do esperado.
4. Para aplicar (quando houver comandos automatizados permitidos):
   - Clique em **Aprovar e Aplicar no MikroTik**.
   - No modal de confirmação humana, digite exatamente **`CONFIRMO APLICAR`** e confirme.
   - Após aplicar, o botão **Executar Rollback** fica disponível caso deseje restaurar o estado anterior.

---

### 4.6 Histórico & Comparação (`/history`)
- **Gráfico de Evolução:** exibe a linha temporal do **Score (0–100)** vs **Total de Achados** armazenados no SQLite local.
- **Comparar Execuções:** selecione uma **Auditoria Base (A)** e uma **Auditoria Comparada (B)** e clique em **Comparar** para visualizar:
  - Delta de pontuação (ex.: `+86 pts`), achados **Resolvidos**, **Novos** e **Persistentes**.
  - Gráfico de barras comparativo lado a lado por severidade.
  - Lista de badges com todos os IDs de regras corrigidas entre A e B.

---

### 4.7 Exportar Relatórios (`/reports`)
1. Selecione qualquer auditoria salva no histórico.
2. Visualize a prévia executiva e a distribuição de severidades.
3. Baixe o relatório sanitizado em:
   - **PDF** (`netaudit-<id>.pdf`, gerado localmente via ReportLab)
   - **Markdown** (`netaudit-<id>.md`)
   - **JSON** (`netaudit-<id>.json`)

---

## 5. Preparando um MikroTik Real para Auditoria

Para auditar um roteador MikroTik real com segurança mínima recomendada:

1. **Crie um usuário dedicado somente leitura** para a coleta inicial (no WinBox/Terminal):
   ```routeros
   /user group add name=netaudit-ro policy=read,api,ssh,sensitive,!write,!policy,!password
   /user add name=netaudit group=netaudit-ro password="USE-UMA-SENHA-LONGA-E-UNICA" address=192.168.88.0/24
   ```
   *(Se for utilizar a funcionalidade de aplicação automática de correções aprovadas, o usuário precisará de permissão de escrita controlada e backup habilitado.)*
2. **Prefira API-TLS (`8729`) ou SSH (`22`)** restrito ao IP da estação de auditoria (`/ip service set api-ssl address=192.168.88.X/32`).
3. **Informe as credenciais via variáveis de ambiente** no terminal do backend antes de iniciar o Uvicorn (em vez de gravá-las em arquivos):
   ```powershell
   $env:NETAUDIT_ROS_USER = "netaudit"
   $env:NETAUDIT_ROS_PASS = "SUA-SENHA-FORTE"
   ```
4. Sempre valide mudanças em janela controlada e utilize o **Safe Mode** (`Ctrl+X` no terminal RouterOS) quando estiver operando diretamente no equipamento.

---

## 6. Referência Rápida da CLI (`netaudit-core`)

Você também pode chamar o motor em Rust diretamente pelo terminal (`core/target/release/netaudit-core.exe`):

```powershell
# Varredura LAN simulada (--mock) dentro do escopo
.\core\target\release\netaudit-core.exe lan-scan --scope 192.168.88.0/24 --mock

# Varredura Wi-Fi local (netsh no Windows) ou simulada
.\core\target\release\netaudit-core.exe wifi-scan --mock

# Coleta RouterOS em modo somente leitura (real ou --mock)
.\core\target\release\netaudit-core.exe mikrotik-collect --host 192.168.88.1 --scope 192.168.88.0/24 --mock

# Teste de performance (gateway, internet, DNS UDP)
.\core\target\release\netaudit-core.exe perf-test --gateway 192.168.88.1 --scope 192.168.88.0/24 --mock

# Validar arquivo de comandos RouterOS contra a allowlist
.\core\target\release\netaudit-core.exe validate-commands --commands-file .\meu_script.rsc
```

Todos os subcomandos retornam JSON padronizado no formato:
```json
{
  "ok": true,
  "data": { ... },
  "error": null,
  "duration_ms": 12
}
```

---

## 7. Segurança, Privacidade e Guardrails

- **Privacidade 100% Local:** nenhuma informação é enviada para nuvem; LLM (`qwen2.5-coder:7b`) e embeddings (`nomic-embed-text`) rodam exclusivamente no Ollama local.
- **Bloqueio de Escopo:** `ScopeValidator` (Rust e Python) rejeita qualquer IP ou sub-rede fora da lista autorizada.
- **Allowlist e Denylist RouterOS:** comandos destrutivos como `/system reset-configuration`, `/system shutdown`, `/system reboot`, `/user remove`, `/file remove`, `/tool fetch` e encadeamentos (`;`, `&&`, `||`) são bloqueados automaticamente em duas camadas (Python + Rust).
- **Mascaramento de Segredos:** campos e padrões inline contendo `password`, `secret`, `community`, `passphrase`, `token` e `api_key` são substituídos por `***MASKED***` antes de gravação no SQLite, logs de tool calls, prompts de IA e relatórios exportados.

---

## 8. Solução de Problemas (FAQ)

| Sintoma | Causa Provável | Como Resolver |
|---|---|---|
| Badge **Ollama IA: Fallback** na barra lateral | Serviço Ollama parado ou modelo `qwen2.5-coder:7b` não baixado | Inicie o Ollama e rode `ollama pull qwen2.5-coder:7b` e `ollama pull nomic-embed-text`. O sistema continua funcionando com análise determinística enquanto estiver offline. |
| Erro `Binário netaudit-core não encontrado` | Core Rust ainda não compilado | Execute `cd core; cargo build --release` ou defina `NETAUDIT_CORE_BIN` apontando para o executável. |
| Erro `Alvo fora do escopo autorizado` | IP do MikroTik não pertence a nenhuma sub-rede em **Configuração** | Adicione o CIDR correspondente em **Configuração → Sub-redes / IPs Permitidos** e salve. |
| Erro `HTTP 403` ao tentar iniciar auditoria | Aviso de uso autorizado ainda não foi aceito | Recarregue `http://localhost:3000` e confirme o modal de uso autorizado. |
| Como zerar histórico e consentimento para novo teste | Banco SQLite local em `data/netaudit.db` | Pare o backend Uvicorn, remova `data/netaudit.db` e inicie o backend novamente. |
