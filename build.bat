@echo off
setlocal
title SS5 - build app
cd /d "%~dp0"

where node >nul 2>nul || (
  echo Node.js nao encontrado. Instala em https://nodejs.org/ e volta a correr este ficheiro.
  pause
  exit /b 1
)

echo [1/2] A instalar o Electron e o empacotador (so da primeira vez demora)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo Falhou a instalacao das dependencias.
  pause
  exit /b 1
)

echo.
echo [2/2] A compilar a app para Windows...
call npm run build
if errorlevel 1 (
  echo Falhou a compilacao.
  pause
  exit /b 1
)

rem Give this compiled copy a new, empty Electron profile. The developer's
rem normal SS5 profile is left untouched; this copy saves separately on use.
set "BUILD_ID=%RANDOM%-%RANDOM%-%RANDOM%-%RANDOM%"
> "%~dp0dist\SS5-win32-x64\build-profile.json" echo {"id":"%BUILD_ID%"}
if errorlevel 1 (
  echo Falhou ao preparar o perfil limpo da app compilada.
  pause
  exit /b 1
)

echo.
echo Pronto! A app esta em:
echo   %~dp0dist\SS5-win32-x64\SS5.exe
echo (Podes copiar a pasta "SS5-win32-x64" inteira para onde quiseres.)
echo A primeira abertura comeca sem contas guardadas. O teu perfil de desenvolvimento fica intacto.
explorer "%~dp0dist\SS5-win32-x64"
pause
