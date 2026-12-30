@echo off
setlocal
cd /d "%~dp0..\..\"
set "PATH=%~dp0..\..\tools\node24;%PATH%"
set "N8N_LISTEN_ADDRESS=127.0.0.1"
"tools\node24\node.exe" "tools\n8n\node_modules\n8n\bin\n8n" start
pause
