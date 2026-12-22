@echo off
rem Abre o MyLayer Studio: instala e monta na primeira vez, depois inicia o servidor e abre o navegador.
rem Deixe esta janela aberta enquanto usa. Para fechar o Studio, feche a janela.
title MyLayer Studio
cd /d "%~dp0"

where pnpm >nul 2>nul
if errorlevel 1 (
  echo O pnpm nao foi encontrado. Instale o Node.js e rode: npm install -g pnpm
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias, so na primeira vez...
  call pnpm install || goto :erro
)
if not exist apps\web\dist\index.html (
  echo Montando a interface, so na primeira vez...
  call pnpm build || goto :erro
)

start "" http://localhost:4517
call pnpm start
goto :eof

:erro
echo.
echo Algo falhou acima. Copie a mensagem e peca ajuda.
pause
exit /b 1
