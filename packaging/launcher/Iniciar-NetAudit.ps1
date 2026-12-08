$ErrorActionPreference = "Stop"

$AppHome = Split-Path -Parent $MyInvocation.MyCommand.Path
Get-ChildItem -Path $AppHome -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
$DataDir = Join-Path $env:LOCALAPPDATA "NetAudit\data"
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

$env:NETAUDIT_HOME = $AppHome
$env:NETAUDIT_DATA_DIR = $DataDir
$env:NETAUDIT_CORE_BIN = Join-Path $AppHome "core\netaudit-core.exe"
$env:NO_PROXY = "localhost,127.0.0.1"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8000"

$ApiExe = Join-Path $AppHome "api\netaudit-api.exe"
$NodeExe = Join-Path $AppHome "web\node.exe"
$ServerJs = Join-Path $AppHome "web\server.js"

if (-not (Test-Path $ApiExe)) {
    Write-Host "ERRO: $ApiExe nao encontrado." -ForegroundColor Red
    Read-Host "Pressione ENTER para sair" | Out-Null
    exit 1
}
if (-not (Test-Path $NodeExe) -or -not (Test-Path $ServerJs)) {
    Write-Host "ERRO: Runtime web standalone nao encontrado em $AppHome\web." -ForegroundColor Red
    Read-Host "Pressione ENTER para sair" | Out-Null
    exit 1
}

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  NetAudit - Iniciando servicos locais (100% local) " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "Dados salvos em: $DataDir"

$ApiProc = Start-Process -FilePath $ApiExe -WorkingDirectory (Split-Path $ApiExe) -PassThru -WindowStyle Hidden
$env:PORT = "3000"
$env:HOSTNAME = "127.0.0.1"
$WebProc = Start-Process -FilePath $NodeExe -ArgumentList "`"$ServerJs`"" -WorkingDirectory (Join-Path $AppHome "web") -PassThru -WindowStyle Hidden

try {
    Write-Host "Aguardando API (http://127.0.0.1:8000) e Interface (http://localhost:3000)..."
    [System.Net.WebRequest]::DefaultWebProxy = $null
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/health" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {
            # retry
        }
    }

    if (-not $ready) {
        Write-Host "Aviso: API demorou para responder. Verifique se a porta 8000 esta livre." -ForegroundColor Yellow
    }

    $EdgePath = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    if (-not (Test-Path $EdgePath)) {
        $EdgePath = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    }

    if (Test-Path $EdgePath) {
        Start-Process -FilePath $EdgePath -ArgumentList "--app=http://localhost:3000"
    } else {
        Start-Process "http://localhost:3000"
    }

    Write-Host ""
    Write-Host "NetAudit em execucao em http://localhost:3000" -ForegroundColor Green
    Write-Host "NAO feche esta janela enquanto estiver usando o aplicativo." -ForegroundColor Yellow
    Write-Host "Pressione ENTER ou feche esta janela para encerrar o NetAudit."
    Read-Host | Out-Null
} finally {
    if ($WebProc -and -not $WebProc.HasExited) { Stop-Process -Id $WebProc.Id -Force -ErrorAction SilentlyContinue }
    if ($ApiProc -and -not $ApiProc.HasExited) { Stop-Process -Id $ApiProc.Id -Force -ErrorAction SilentlyContinue }
    Write-Host "NetAudit encerrado com seguranca."
}
