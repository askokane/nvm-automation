@echo off
setlocal
cd /d "%~dp0..\..\automation"
node --env-file=.env watch.mjs --drafts
pause
