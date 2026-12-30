@echo off
setlocal
cd /d "%~dp0..\..\automation"
powershell.exe -NoProfile -Command "$key=Read-Host 'Paste Zernio API key (hidden, Enter reuses saved key)' -AsSecureString; try { $env:NVM_TEMP_KEY=[System.Net.NetworkCredential]::new('', $key).Password; node zernio-connect.mjs } finally { $env:NVM_TEMP_KEY=$null; $key.Dispose() }"
pause
