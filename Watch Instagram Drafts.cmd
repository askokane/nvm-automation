@echo off
setlocal
cd /d "%~dp0automation"
node --env-file=.env watch.mjs --drafts
pause
