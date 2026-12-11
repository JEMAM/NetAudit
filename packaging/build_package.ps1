$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$DistRoot = Join-Path $Root "dist"
$Stage = Join-Path $DistRoot "NetAudit"

Write-Host "=== [1/5] Limpando pasta dist ===" -ForegroundColor Cyan
if (Test-Path $Stage) { Remove-Item -Recurse -Force $Stage }
New-Item -ItemType Directory -Force -Path $Stage | Out-Null

Write-Host "=== [2/5] Compilando Core Rust (netaudit-core.exe) ===" -ForegroundColor Cyan
Push-Location (Join-Path $Root "core")
try {
    if ($env:SSL_CERT_FILE) {
        $env:CARGO_HTTP_CAINFO = $env:SSL_CERT_FILE
        $env:CARGO_HTTP_CHECK_REVOKE = "false"
    }
    cargo build --release
    if ($LASTEXITCODE -ne 0) { throw "Falha no cargo build --release" }
} finally {
    Pop-Location
}
New-Item -ItemType Directory -Force -Path (Join-Path $Stage "core") | Out-Null
Copy-Item (Join-Path $Root "core\target\release\netaudit-core.exe") (Join-Path $Stage "core\netaudit-core.exe")

Write-Host "=== [3/5] Empacotando API Python (PyInstaller) ===" -ForegroundColor Cyan
$VenvPy = Join-Path $Root "agents\.venv\Scripts\python.exe"
$PyInstallerExe = Join-Path $Root "agents\.venv\Scripts\pyinstaller.exe"
if (-not (Test-Path $PyInstallerExe)) {
    Write-Host "Instalando PyInstaller no virtualenv..."
    uv pip install --python $VenvPy pyinstaller
}
Push-Location $Root
try {
    & $PyInstallerExe --noconfirm --clean (Join-Path $Root "packaging\netaudit-api.spec")
    if ($LASTEXITCODE -ne 0) { throw "Falha no PyInstaller" }
} finally {
    Pop-Location
}
Copy-Item -Recurse -Force (Join-Path $Root "dist\netaudit-api") (Join-Path $Stage "api")
Remove-Item -Recurse -Force (Join-Path $Root "dist\netaudit-api") -ErrorAction SilentlyContinue

Write-Host "=== [4/5] Compilando Frontend Next.js (standalone) ===" -ForegroundColor Cyan
Push-Location (Join-Path $Root "web")
try {
    $env:NETAUDIT_STANDALONE = "1"
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Falha no npm run build" }
} finally {
    Pop-Location
}
$WebStage = Join-Path $Stage "web"
New-Item -ItemType Directory -Force -Path $WebStage | Out-Null
Copy-Item -Recurse -Force (Join-Path $Root "web\.next\standalone\*") $WebStage
New-Item -ItemType Directory -Force -Path (Join-Path $WebStage ".next\static") | Out-Null
Copy-Item -Recurse -Force (Join-Path $Root "web\.next\static\*") (Join-Path $WebStage ".next\static")
if (Test-Path (Join-Path $Root "web\public")) {
    Copy-Item -Recurse -Force (Join-Path $Root "web\public") (Join-Path $WebStage "public")
}
$NodeSrc = (Get-Command node).Source
Copy-Item $NodeSrc (Join-Path $WebStage "node.exe")

Write-Host "=== [5/5] Copiando regras, conhecimento, launchers e gerando ZIP ===" -ForegroundColor Cyan
Copy-Item -Recurse -Force (Join-Path $Root "rules") (Join-Path $Stage "rules")
Copy-Item -Recurse -Force (Join-Path $Root "knowledge") (Join-Path $Stage "knowledge")
Copy-Item -Force (Join-Path $Root "packaging\launcher\*") $Stage

$ZipPath = Join-Path $DistRoot "NetAudit-Portable-win64.zip"
if (Test-Path $ZipPath) { Remove-Item -Force $ZipPath }
Push-Location $DistRoot
try {
    tar.exe -a -c -f $ZipPath "NetAudit"
    if ($LASTEXITCODE -ne 0) { throw "Falha ao compactar ZIP com tar.exe" }
} finally {
    Pop-Location
}

$Hash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash
Set-Content -Path "$ZipPath.sha256" -Value "$Hash  NetAudit-Portable-win64.zip"

Write-Host ""
Write-Host "PACOTE PRONTO PARA GOOGLE DRIVE:" -ForegroundColor Green
Write-Host "  ZIP:    $ZipPath"
Write-Host "  SHA256: $Hash"

$Iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (Test-Path $Iscc) {
    Write-Host "Inno Setup detectado! Gerando NetAudit-Setup-win64.exe..." -ForegroundColor Cyan
    & $Iscc (Join-Path $Root "packaging\inno\NetAudit.iss")
    $SetupPath = Join-Path $DistRoot "NetAudit-Setup-win64.exe"
    if (Test-Path $SetupPath) {
        $SetupHash = (Get-FileHash -Path $SetupPath -Algorithm SHA256).Hash
        Set-Content -Path "$SetupPath.sha256" -Value "$SetupHash  NetAudit-Setup-win64.exe"
        Write-Host "  SETUP:  $SetupPath" -ForegroundColor Green
        Write-Host "  SHA256: $SetupHash"
    }
} else {
    Write-Host "Dica: Para gerar tambem o NetAudit-Setup-win64.exe, instale o Inno Setup 6 e execute packaging\inno\NetAudit.iss." -ForegroundColor Yellow
}
