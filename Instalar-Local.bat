@echo off
cd /d "%~dp0"
title NetAudit - Instalador Local (Windows 11)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar_local.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERRO] Falha na instalacao. Verifique a mensagem acima.
    pause
)
