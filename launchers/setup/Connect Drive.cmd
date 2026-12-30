@echo off
setlocal
cd /d "%~dp0..\..\automation"
node drive-connect.mjs
pause
