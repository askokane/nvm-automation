@echo off
cd /d "%~dp0..\..\"
if exist "automation\previews\index.html" (
  start "" "%~dp0..\..\automation\previews\index.html"
) else (
  echo Start Watch Drive.cmd first.
  pause
)
