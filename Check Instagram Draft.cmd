@echo off
setlocal
cd /d "%~dp0automation"
node --env-file=.env check-draft.mjs
pause
