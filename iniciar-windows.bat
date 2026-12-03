@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale Node.js 20 ou superior: https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules (
  echo Instalando dependencias do jogo...
  call npm install
  if errorlevel 1 (
    echo Falha ao instalar dependencias.
    pause
    exit /b 1
  )
)
echo.
echo Iniciando Stop! Online...
echo Abra http://localhost:3000 no navegador.
echo Para jogar em LAN, compartilhe o IP deste computador com a porta 3000.
echo.
call npm start
pause
