@echo off
setlocal
cd /d "%~dp0..\..\automation"
node --env-file=.env dry-test.mjs
pause
