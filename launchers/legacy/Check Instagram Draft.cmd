@echo off
setlocal
cd /d "%~dp0..\..\automation"
node --env-file=.env check-draft.mjs
pause
