@echo off
cd /d "%~dp0"
if exist "automation\drafts\index.html" (
  start "" "%~dp0automation\drafts\index.html"
) else (
  echo Start Watch Instagram Drafts.cmd first.
  pause
)
