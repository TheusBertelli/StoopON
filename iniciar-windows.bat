@echo off
setlocal
cd /d "%~dp0"
title StoopON! - Inicializador LAN
if not defined PORT set PORT=3000

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao foi encontrado.
  echo Instale Node.js 20 ou superior em https://nodejs.org/ e execute este arquivo novamente.
  pause
  exit /b 1
)

for /f %%V in ('node -p "parseInt(process.versions.node.split('.')[0],10)"') do set NODE_MAJOR=%%V
if not defined NODE_MAJOR (
  echo Nao foi possivel identificar a versao do Node.js.
  pause
  exit /b 1
)
if %NODE_MAJOR% LSS 20 (
  echo Este projeto requer Node.js 20 ou superior. Versao detectada: %NODE_MAJOR%.
  echo Atualize o Node.js em https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\express\package.json" (
  echo Instalando dependencias necessarias na primeira execucao...
  call npm install
  if errorlevel 1 (
    echo Falha ao instalar dependencias. Verifique a conexao com a internet e tente novamente.
    pause
    exit /b 1
  )
)

rem Detecta uma instancia ativa e evita reutilizar silenciosamente uma versao antiga.
set RUNNING_VERSION=
for /f %%V in ('powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:%PORT%/health' -TimeoutSec 2; if($r.service -eq 'stoopon-lan'){if($r.version){$r.version}else{'legacy'}} } catch {}"') do set RUNNING_VERSION=%%V
if "%RUNNING_VERSION%"=="1.6.0" goto already_running
if defined RUNNING_VERSION (
  echo Ja existe uma instancia antiga do StoopON! em execucao: %RUNNING_VERSION%.
  echo Feche a janela antiga do servidor e execute este inicializador novamente.
  pause
  exit /b 1
)

echo Iniciando servidor StoopON! em uma janela separada...
start "StoopON! - Servidor LAN" cmd /k "cd /d ""%~dp0"" && npm start"

set ATTEMPT=0
:wait_server
powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:%PORT%/health' -TimeoutSec 1; if($r.service -eq 'stoopon-lan' -and $r.version -eq '1.6.0'){exit 0} } catch {}; exit 1" >nul 2>nul
if not errorlevel 1 goto server_ready
set /a ATTEMPT+=1
if %ATTEMPT% GEQ 20 goto server_failed
timeout /t 1 /nobreak >nul
goto wait_server

:already_running
echo StoopON! 1.6.0 ja esta em execucao.
start "" "http://127.0.0.1:%PORT%"
exit /b 0

:server_ready
echo.
echo StoopON! esta pronto em http://127.0.0.1:%PORT%
start "" "http://127.0.0.1:%PORT%"
echo A janela "StoopON! - Servidor LAN" precisa permanecer aberta durante o jogo.
echo Para outros dispositivos, use o endereco LAN exibido nessa janela.
echo.
exit /b 0

:server_failed
echo.
echo O servidor nao respondeu em http://127.0.0.1:%PORT%.
echo Consulte a janela "StoopON! - Servidor LAN" para ver o erro de inicializacao.
echo Se a porta %PORT% ja estiver ocupada, feche o programa que a utiliza ou inicie com PORT=3001.
echo.
pause
exit /b 1
