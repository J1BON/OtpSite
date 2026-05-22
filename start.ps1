# OTP - J1BON one-click start (PowerShell)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host " OTP - J1BON  (PvaDeals + Durain SMS)" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: Node.js not found. Install Node 20+." -ForegroundColor Red
  exit 1
}

if (-not (Test-Path "node_modules")) {
  Write-Host "[1/4] Installing dependencies..." -ForegroundColor Yellow
  npm install
}

if (-not (Test-Path ".env") -and -not (Test-Path ".env.local")) {
  Write-Host "ERROR: Create .env or .env.local from .env.example" -ForegroundColor Red
  exit 1
}

Write-Host "[2/4] Environment OK" -ForegroundColor Green
Write-Host "[3/4] Pre-flight..." -ForegroundColor Yellow
node scripts/start-preflight.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[4/4] Starting http://localhost:3000" -ForegroundColor Green
Start-Sleep -Seconds 2
Start-Process "http://localhost:3000"
npm run dev
