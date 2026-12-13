@echo off
setlocal
title SS5 - Steam Station 5 (local server)
cd /d "%~dp0"

set PORT=5577

where node >nul 2>nul || (
  echo Node.js nao encontrado. Instala em https://nodejs.org/ e volta a correr este ficheiro.
  pause
  exit /b 1
)

echo A iniciar o site em http://127.0.0.1:%PORT%/
echo Fecha esta janela (ou Ctrl+C) para parar.
echo.

rem Abre o browser passado 1 segundo, enquanto o servidor arranca
start "" cmd /c "timeout /t 1 >nul & start http://127.0.0.1:%PORT%/"

node server.js %PORT%
pause
