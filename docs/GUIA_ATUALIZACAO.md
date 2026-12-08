# Guia de Atualização — NetAudit (Distribuição via Google Drive)

Este guia explica passo a passo o que fazer sempre que você alterar o **NetAudit** e precisar enviar uma nova versão para o cliente.

---

## 1. Onde ficam os dados do cliente (Por que nada é perdido)

Quando o cliente executa o aplicativo via `NetAudit.bat`, o launcher define `NETAUDIT_DATA_DIR=%LOCALAPPDATA%\NetAudit\data`.
Portanto:
- **Pasta do programa** (onde o cliente extrai o `.zip`): contém apenas executáveis, frontend, `rules/` e `knowledge/`.
- **Pasta de dados do usuário** (`%LOCALAPPDATA%\NetAudit\data`): guarda `netaudit.db` (histórico, consentimento e configurações), `agno_sessions.db` e `lancedb/`.

Ao substituir a pasta do programa por uma nova versão, **o histórico, o aceite de uso autorizado e as configurações do cliente permanecem intactos**.

---

## 2. Passo a Passo — Atualização Completa (Código Rust, Python, Next.js ou Tudo)

Use este fluxo sempre que alterar `core/`, `agents/`, `web/` ou `packaging/`.

### Passo 1: Rodar os testes antes de empacotar
```powershell
# 1) Testes do Core Rust
cd core
if ($env:SSL_CERT_FILE) {
    $env:CARGO_HTTP_CAINFO = $env:SSL_CERT_FILE
    $env:CARGO_HTTP_CHECK_REVOKE = "false"
}
cargo test
cd ..

# 2) Testes da API FastAPI, Agentes e Segurança
cd agents
$env:PYTHONPATH = "."
.\.venv\Scripts\pytest.exe -v
cd ..
```

### Passo 2: Atualizar a versão (opcional, recomendado)
Se quiser versionar o instalador ou pacote:
- Edite `#define MyAppVersion "0.1.0"` em `packaging/inno/NetAudit.iss`.
- Edite `version = "0.1.0"` em `agents/pyproject.toml` e `web/package.json`.

### Passo 3: Gerar o novo pacote distribuível
Na raiz do projeto (`NetAudit/`), execute:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\packaging\build_package.ps1
```
O script irá:
1. Limpar `dist/NetAudit/` (garantindo que nenhum `data/` ou banco local vá junto).
2. Compilar `core/target/release/netaudit-core.exe`.
3. Empacotar `agents/` em `api/netaudit-api.exe` via PyInstaller.
4. Compilar `web/` (`npm run build` em modo `standalone`) + copiar `node.exe`.
5. Copiar `rules/`, `knowledge/` e os launchers (`NetAudit.bat`, `Iniciar-NetAudit.ps1`, `Configurar-Ollama.bat`, `LEIA-ME-CLIENTE.txt`).
6. Gerar:
   - `dist/NetAudit-Portable-win64.zip`
   - `dist/NetAudit-Portable-win64.zip.sha256`
   - *(Se o Inno Setup 6 estiver instalado)* `dist/NetAudit-Setup-win64.exe` e `.sha256`.

> **Importante:** antes de rodar `build_package.ps1`, certifique-se de que nenhum processo `node.exe` ou `netaudit-api.exe` esteja travando arquivos em `web/.next` ou `dist/`.

### Passo 4: Subir no Google Drive
1. Acesse a pasta do projeto no **Google Drive**.
2. Envie o novo `dist/NetAudit-Portable-win64.zip` (você pode usar **"Gerenciar versões"** no arquivo existente para manter exatamente o mesmo link de compartilhamento, ou subir com nome versionado ex.: `NetAudit-Portable-v0.2.0-win64.zip`).
3. Copie o conteúdo de `dist/NetAudit-Portable-win64.zip.sha256` caso queira enviar o hash de verificação ao cliente.

---

## 3. Atualização Leve (Somente Regras YAML ou Base de Conhecimento)

Se você alterou **apenas** arquivos em `rules/*.yaml` (ex.: novas CVEs em `rules/cves.yaml` ou novas regras RouterOS) ou textos em `knowledge/*.md`:
- **Não precisa recompilar nem enviar os ~237 MB novamente.**
- Basta enviar ao cliente os arquivos `.yaml` ou `.md` modificados para que ele substitua dentro das pastas `rules\` ou `knowledge\` da instalação atual e reinicie o `NetAudit.bat`.

---

## 4. Instruções para Enviar ao Cliente na Atualização

Você pode copiar e enviar este texto ao cliente junto com o link do Google Drive:

> **Atualização do NetAudit disponível**
> 1. Feche o NetAudit atual (pressione `Enter` ou feche a janela do console do `NetAudit.bat`).
> 2. Baixe o novo `NetAudit-Portable-win64.zip` no link do Google Drive.
> 3. Extraia o conteúdo **substituindo** a pasta anterior (ou apague a pasta antiga e extraia a nova).
> 4. Abra novamente o `NetAudit.bat`.
>
> *Obs.: Suas auditorias anteriores, configurações e aceite de uso autorizado ficam salvos em `%LOCALAPPDATA%\NetAudit\data` e não serão perdidos.*

---

## 5. Checklist Rápido Antes de Liberar

- [ ] `cargo test` e `pytest -v` passaram 100%.
- [ ] `dist/NetAudit/` **não** contém pasta `data/` nem credenciais de ambiente (`NETAUDIT_ROS_PASS`).
- [ ] Testado localmente abrindo `dist\NetAudit\NetAudit.bat` e validando `http://localhost:3000`.
- [ ] Novo `.zip` enviado ao Google Drive com SHA-256 atualizado.
