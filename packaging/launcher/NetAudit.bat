@echo off
cd /d "%~dp0"
title NetAudit - Auditoria de Rede LAN / Wi-Fi / MikroTik
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Iniciar-NetAudit.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERRO] Falha ao iniciar o NetAudit. Veja a mensagem acima.
    pause
)
