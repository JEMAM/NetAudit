$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Refresh-Path {
    $machine = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $user = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$machine;$user;$env:USERPROFILE\.cargo\bin"
}

function Ensure-Tool {
    param(
        [string]$Cmd,
        [string]$WingetId,
        [string]$Label
    )
    if (Get-Command $Cmd -ErrorAction SilentlyContinue) {
        Write-Host "[OK] $Label encontrado." -ForegroundColor Green
        return
    }
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        throw "$Label nao encontrado e winget indisponivel. Instale manualmente e execute novamente."
    }
    Write-Host "[INSTALANDO] $Label via winget ($WingetId)..." -ForegroundColor Yellow
    winget install --id $WingetId -e --accept-package-agreements --accept-source-agreements
    Refresh-Path
    if (-not (Get-Command $Cmd -ErrorAction SilentlyContinue)) {
        throw "$Label foi instalado, mas ainda nao esta no PATH. Feche esta janela, abra um novo terminal e rode Instalar-Local.bat novamente."
    }
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  NetAudit - Instalacao Local (Sem executaveis nao assinados)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

Refresh-Path
Ensure-Tool -Cmd "python" -WingetId "Python.Python.3.12" -Label "Python 3.12"
Ensure-Tool -Cmd "node" -WingetId "OpenJS.NodeJS.LTS" -Label "Node.js LTS"
Ensure-Tool -Cmd "cargo" -WingetId "Rustlang.Rustup" -Label "Rust / Cargo"

# Check MSVC linker (vswhere / cl / rustup toolchain)
$rustupTarget = rustup target list --installed 2>$null
if (-not $rustupTarget) {
    Write-Host "Inicializando toolchain Rust..." -ForegroundColor Yellow
    rustup default stable-x86_64-pc-windows-msvc
}

Write-Host ""
Write-Host "=== [1/4] Compilando Core Rust (netaudit-core.exe) ===" -ForegroundColor Cyan
Push-Location (Join-Path $Root "core")
try {
    if ($env:SSL_CERT_FILE) {
        $env:CARGO_HTTP_CAINFO = $env:SSL_CERT_FILE
        $env:CARGO_HTTP_CHECK_REVOKE = "false"
    }
    cargo build --release
    if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar core Rust." }
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "=== [2/4] Configurando ambiente Python (agents\.venv) ===" -ForegroundColor Cyan
$AgentsDir = Join-Path $Root "agents"
$VenvDir = Join-Path $AgentsDir ".venv"
$VenvPy = Join-Path $VenvDir "Scripts\python.exe"
if (-not (Test-Path $VenvPy)) {
    python -m venv $VenvDir
}
Push-Location $AgentsDir
try {
    & $VenvPy -m pip install --upgrade pip
    & $VenvPy -m pip install -e .
    if ($LASTEXITCODE -ne 0) { throw "Falha ao instalar dependencias Python." }
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "=== [3/4] Instalando e compilando Frontend Next.js (web/) ===" -ForegroundColor Cyan
Push-Location (Join-Path $Root "web")
try {
    npm install
    if ($LASTEXITCODE -ne 0) { throw "Falha no npm install." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Falha no npm run build." }
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "=== [4/4] Verificando Ollama e criando atalho ===" -ForegroundColor Cyan
if (Get-Command ollama -ErrorAction SilentlyContinue) {
    Write-Host "[OK] Ollama detectado. Verificando modelos recomendados..." -ForegroundColor Green
    $tags = ollama list 2>$null | Out-String
    if ($tags -notmatch "qwen2.5-coder") {
        Write-Host "Baixando qwen2.5-coder:7b..." -ForegroundColor Yellow
        ollama pull qwen2.5-coder:7b
    }
    if ($tags -notmatch "nomic-embed-text") {
        Write-Host "Baixando nomic-embed-text..." -ForegroundColor Yellow
        ollama pull nomic-embed-text
    }
} else {
    Write-Host "[AVISO] Ollama nao encontrado. Instale em https://ollama.com/download se desejar analise por IA." -ForegroundColor Yellow
}

try {
    $WshShell = New-Object -ComObject WScript.Shell
    $Desktop = [Environment]::GetFolderPath("Desktop")
    $Shortcut = $WshShell.CreateShortcut((Join-Path $Desktop "NetAudit.lnk"))
    $Shortcut.TargetPath = Join-Path $Root "Rodar-Local.bat"
    $Shortcut.WorkingDirectory = $Root
    $Shortcut.IconLocation = "$env:SystemRoot\System32\imageres.dll,101"
    $Shortcut.Save()
    Write-Host "[OK] Atalho criado na Area de Trabalho: NetAudit.lnk" -ForegroundColor Green
} catch {
    Write-Host "Aviso: nao foi possivel criar atalho automatico na Area de Trabalho." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  Instalacao concluida! Execute Rodar-Local.bat ou o atalho." -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Read-Host "Pressione ENTER para iniciar o NetAudit agora ou feche a janela" | Out-Null
& (Join-Path $Root "Rodar-Local.bat")
