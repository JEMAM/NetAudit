# NetAudit — Auditoria Automatizada de Rede LAN, Wi-Fi e MikroTik com Agentes de IA

> **AVISO DE USO AUTORIZADO:** O NetAudit executa descoberta de rede, análise Wi-Fi, coleta RouterOS e testes de performance. Seu uso é restrito **exclusivamente a redes próprias ou mediante autorização explícita do proprietário**. Na primeira execução, o sistema exige confirmação formal antes de liberar qualquer auditoria.

📘 **Documentação de Uso:** Consulte o **[Manual do Usuário Completo](docs/MANUAL_USUARIO.md)** com passo a passo de todas as telas, interpretação dos gráficos, preparação de MikroTik real, comandos CLI e FAQ.

🔄 **Empacotamento e Atualizações (Google Drive):** Consulte o **[Guia de Atualização](docs/GUIA_ATUALIZACAO.md)** para gerar novas versões (`packaging/build_package.ps1`) e enviar atualizações ao cliente sem perda de histórico.

---

## 1. Visão Geral e Arquitetura

O NetAudit combina coleta e detecção determinística em **Rust** (`netaudit-core`), orquestração multiagente local com **Agno + Ollama (`qwen2.5-coder:7b`)** em **Python 3.12**, persistência em **SQLite**, RAG local com **LanceDB + `nomic-embed-text`** e interface moderna em **Next.js**.

```text
NetAudit/
├── .agent/
│   ├── skills/           # 8 skills do Antigravity com scripts auxiliares
│   ├── rules/            # Guardrails de segurança, estilo e pt-BR
│   └── workflows/        # /audit-full, /audit-mikrotik, /fix-plan
├── core/                 # Workspace Rust (`netaudit-core`)
│   └── crates/
│       ├── netaudit-common/  # Envelope JSON, ScopeValidator, mascaramento, allowlist, mock
│       ├── net-scan/         # ARP/TCP scan concorrente, detecção IP duplicado
│       ├── wifi-scan/        # netsh (Windows) / nmcli (Linux) / airport (macOS)
│       ├── ros-client/       # RouterOS API 8728/8729 TLS + SSH (russh), read-only padrão
│       ├── perf-test/        # Ping/jitter/perda, DNS UDP benchmark, MTU
│       ├── checks/           # Motor determinístico YAML + correlação CVEs + score 0-100
│       └── netaudit-cli/     # Binário CLI `netaudit-core`
├── rules/                # Checklist em YAML (mikrotik, lan, wifi, performance, cves)
├── knowledge/            # Documentos locais para RAG (hardening, CIS, CVEs, QoS)
├── agents/               # Agno Team (coordinate) + FastAPI (SSE) + SQLite + pytest
└── web/                  # Next.js 14+ (App Router, Tailwind, shadcn/ui, Recharts)
```

---

## 2. Instalação Rápida no Windows 11 (Direto do GitHub)

Para instalar diretamente a partir do código-fonte usando apenas runtimes oficiais assinados (sem bloqueio do *Smart App Control* por `.exe` não assinado):

1. Baixe o repositório (`Code → Download ZIP` em https://github.com/JEMAM/NetAudit e extraia, ou `git clone https://github.com/JEMAM/NetAudit.git`).
2. Execute **`Instalar-Local.bat`** (instala Python 3.12, Node.js e Rust via `winget` se necessário, compila o `netaudit-core.exe` localmente e cria um atalho **NetAudit** na Área de Trabalho).
3. Nas próximas vezes, basta abrir **`Rodar-Local.bat`** (ou o atalho na Área de Trabalho).

---

## 3. Pré-requisitos e Instalação Manual

### Modelos Ollama (100% locais — nenhum dado sai da máquina)
```bash
ollama pull qwen2.5-coder:7b
ollama pull nomic-embed-text
```

### 1) Core em Rust (`netaudit-core`)
```powershell
cd core
cargo test
cargo build --release
```
O binário compilado fica disponível em `core/target/release/netaudit-core.exe` (ou `netaudit-core` no Linux/macOS).

### 2) Camada de Agentes Agno + API FastAPI (`agents/`)
```powershell
cd agents
uv venv --python 3.12
uv pip install --python .\.venv\Scripts\python.exe -e ".[dev]"
$env:PYTHONPATH = "."
.\.venv\Scripts\pytest.exe -v
.\.venv\Scripts\uvicorn.exe api.main:app --host 127.0.0.1 --port 8000
```

### 3) Frontend Next.js (`web/`)
```powershell
cd web
npm install
npm run build
npm run start -- -p 3000
```
Acesse `http://localhost:3000`.

---

## 3. Modo Demo/Mock vs. Hardware Real (MikroTik)

- **Modo Demo/Mock:** disponível diretamente na tela **Executar Auditoria** (`Modo Demo Vulnerável` e `Modo Demo Hardened`) e via CLI (`netaudit-core mikrotik-collect --mock ...`). Permite testar todo o pipeline SSE, gráficos, geração de scripts, aprovação, rollback e comparação histórica sem hardware físico.
- **Modo Real (Somente Leitura por Padrão):** configure a sub-rede permitida em **Configuração** e defina as credenciais via variáveis de ambiente (ou keyring do SO), nunca em logs:
  ```powershell
  $env:NETAUDIT_ROS_USER = "netaudit_ro"
  $env:NETAUDIT_ROS_PASS = "sua-senha-forte"
  ```

---

## 4. Guardrails de Segurança Implementados

1. **Validação de Escopo:** `ScopeValidator` (Rust e Python) bloqueia qualquer IP/CIDR fora das sub-redes autorizadas.
2. **Somente Leitura por Padrão:** coletas nunca alteram o roteador.
3. **Remediação Supervisionada:** gerar script exibe backup obrigatório (`/export` + `/system backup save`), comandos validados contra **allowlist** (bloqueando `/system reset-configuration`, `/user remove`, `/tool fetch`, etc.), plano de **rollback** e exige digitação explícita de `CONFIRMO APLICAR`.
4. **Mascaramento de Segredos:** senhas, communities SNMP e tokens são mascarados antes de logs, prompts ao LLM, SQLite e relatórios PDF/MD/JSON.

---

## 5. Testes Automatizados

- **Rust:** `cd core; cargo test`
- **Python / API / E2E:** `cd agents; $env:PYTHONPATH="."; .\.venv\Scripts\pytest.exe -v`
- **Frontend:** `cd web; npm run build`
