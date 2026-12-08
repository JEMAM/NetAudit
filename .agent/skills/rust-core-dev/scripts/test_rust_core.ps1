$ErrorActionPreference = "Stop"
$coreDir = Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..\core")
Push-Location $coreDir
try {
    if ($env:SSL_CERT_FILE) {
        $env:CARGO_HTTP_CAINFO = $env:SSL_CERT_FILE
        $env:CARGO_HTTP_CHECK_REVOKE = "false"
    }
    cargo test
    cargo build --release
} finally {
    Pop-Location
}
