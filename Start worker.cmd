@echo off
setlocal
cd /d "%~dp0"
cd /d "%~dp0automation"
node --env-file=.env server.mjs
pause
