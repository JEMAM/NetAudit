$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $env:LOCALAPPDATA "NetAudit\data"
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

$env:NETAUDIT_HOME = $Root
$env:NETAUDIT_DATA_DIR = $DataDir
$env:NETAUDIT_CORE_BIN = Join-Path $Root "core\target\release\netaudit-core.exe"
$env:PYTHONPATH = (Join-Path $Root "agents")
$env:NO_PROXY = "localhost,127.0.0.1"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8000"

$VenvPy = Join-Path $Root "agents\.venv\Scripts\python.exe"
if (-not (Test-Path $VenvPy) -or -not (Test-Path $env:NETAUDIT_CORE_BIN)) {
    Write-Host "Ambiente ainda nao instalado. Execute Instalar-Local.bat primeiro." -ForegroundColor Red
    Read-Host "Pressione ENTER para sair" | Out-Null
    exit 1
}

$ApiLogOut = Join-Path $DataDir "api.out.log"
$ApiLogErr = Join-Path $DataDir "api.err.log"
$WebLogOut = Join-Path $DataDir "web.out.log"
$WebLogErr = Join-Path $DataDir "web.err.log"

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  NetAudit - Iniciando servicos locais (100% local) " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "Dados salvos em: $DataDir"

$ApiProc = Start-Process -FilePath $VenvPy -ArgumentList "-m uvicorn api.main:app --host 127.0.0.1 --port 8000" -WorkingDirectory (Join-Path $Root "agents") -PassThru -WindowStyle Hidden -RedirectStandardOutput $ApiLogOut -RedirectStandardError $ApiLogErr
$WebProc = Start-Process -FilePath "cmd.exe" -ArgumentList "/c npm run start -- -H 127.0.0.1 -p 3000" -WorkingDirectory (Join-Path $Root "web") -PassThru -WindowStyle Hidden -RedirectStandardOutput $WebLogOut -RedirectStandardError $WebLogErr

try {
    Write-Host "Aguardando API (127.0.0.1:8000) e Interface (127.0.0.1:3000)..."
    [System.Net.WebRequest]::DefaultWebProxy = $null
    $apiReady = $false
    $webReady = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        if (-not $apiReady) {
            try {
                $r1 = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/health" -UseBasicParsing -TimeoutSec 2
                if ($r1.StatusCode -eq 200) { $apiReady = $true }
            } catch {}
        }
        if (-not $webReady) {
            try {
                $r2 = Invoke-WebRequest -Uri "http://127.0.0.1:3000" -UseBasicParsing -TimeoutSec 2
                if ($r2.StatusCode -eq 200) { $webReady = $true }
            } catch {}
        }
        if ($apiReady -and $webReady) { break }
    }

    $TargetUrl = "http://127.0.0.1:3000"
    $EdgePath = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    if (-not (Test-Path $EdgePath)) {
        $EdgePath = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    }
    if (Test-Path $EdgePath) {
        Start-Process -FilePath $EdgePath -ArgumentList "--app=$TargetUrl"
    } else {
        Start-Process $TargetUrl
    }

    Write-Host ""
    Write-Host "NetAudit em execucao em $TargetUrl" -ForegroundColor Green
    Write-Host "NAO feche esta janela enquanto estiver usando o aplicativo." -ForegroundColor Yellow
    Write-Host "Pressione ENTER ou feche esta janela para encerrar."
    Read-Host | Out-Null
} finally {
    if ($WebProc -and -not $WebProc.HasExited) { Stop-Process -Id $WebProc.Id -Force -ErrorAction SilentlyContinue }
    if ($ApiProc -and -not $ApiProc.HasExited) { Stop-Process -Id $ApiProc.Id -Force -ErrorAction SilentlyContinue }
    Write-Host "NetAudit encerrado com seguranca."
}
