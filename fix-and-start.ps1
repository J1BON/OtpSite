# Durain panel fix + sync, then start the combined site
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host " OTP - J1BON — Durain panel fix + start" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path "node_modules")) {
  npm install
}

if (-not (Test-Path ".env") -and -not (Test-Path ".env.local")) {
  Write-Host "ERROR: Create .env or .env.local from .env.example" -ForegroundColor Red
  exit 1
}

Write-Host "Syncing Durain panel catalog (--fix may open panel-login)..." -ForegroundColor Yellow
node scripts/durian-auto-sync.mjs --fix
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Starting site..." -ForegroundColor Green
& "$PSScriptRoot\start.ps1"
