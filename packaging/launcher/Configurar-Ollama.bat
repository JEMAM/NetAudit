@echo off
cd /d "%~dp0"
title NetAudit - Configurar Modelos Locais Ollama
echo ====================================================
echo   NetAudit - Configuracao dos Modelos IA Locais
echo ====================================================
where ollama >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [AVISO] Ollama nao encontrado no PATH.
    echo Baixe em: https://ollama.com/download
    echo Depois execute este script novamente.
    pause
    exit /b 1
)
echo Baixando qwen2.5-coder:7b e nomic-embed-text...
ollama pull qwen2.5-coder:7b
ollama pull nomic-embed-text
echo.
echo Modelos prontos! Voce ja pode iniciar o NetAudit.bat.
pause
