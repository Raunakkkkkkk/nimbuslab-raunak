@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\express\package.json (
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 goto failed
)
powershell.exe -NoProfile -Command "if (!(Test-Path -LiteralPath '.env')) { $s=Read-Host 'Paste the complete Neon pooled URL here (hidden) and press Enter' -AsSecureString; $env:NIMBUS_URL=[System.Net.NetworkCredential]::new('', $s).Password }; node setup.js; exit $LASTEXITCODE"
if errorlevel 1 goto failed
echo Open http://localhost:3000 in Chrome after the server starts.
node server.js
if errorlevel 1 goto failed
exit /b
:failed
echo Setup or startup did not complete. Check the message above.
pause
exit /b 1
