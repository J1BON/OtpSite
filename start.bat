@echo off
title OTP - J1BON
cd /d "%~dp0"
setlocal EnableDelayedExpansion

echo.
echo  ============================================
echo   OTP - J1BON  (PvaDeals + Durain SMS)
echo ============================================
echo   Folder: %CD%
echo.

findstr /C:"\"name\": \"otp-j1bon\"" package.json >nul 2>&1
if errorlevel 1 (
  echo ERROR: Run this from the OtpSite folder, not Desktop\PvaDeals.
  echo        This project must be: ...\Desktop\OtpSite\start.bat
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not on PATH.
  echo Install Node 20+ from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [1/4] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo Install failed.
    pause
    exit /b 1
  )
) else (
  echo [1/4] Dependencies OK
)

if not exist ".env" if not exist ".env.local" (
  echo.
  echo ERROR: No .env or .env.local found.
  echo   copy .env.example .env
  echo Then set SITE_AUTH_* and PVADEALS_API_KEY at minimum.
  echo See DEPLOY.md for the full list.
  echo.
  pause
  exit /b 1
)
echo [2/4] Environment file found

echo [3/4] Pre-flight: verify APIs and sync catalogs...
call node scripts/start-preflight.mjs
if errorlevel 1 (
  echo.
  echo Pre-flight failed. Fix .env and run start.bat again.
  pause
  exit /b 1
)

echo [4/4] Freeing port 3000 and starting dev server...
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":3000" ^| findstr "LISTENING"') do (
  echo   Stopping old process on port 3000 ^(PID %%P^)
  taskkill /F /PID %%P >nul 2>&1
)
echo.
echo   URL:  http://localhost:3000/pvadeals
echo   You should see top nav: OTP - J1BON ^| PvaDeals ^| Durain SMS
echo   Sign in: SITE_AUTH_USERNAME / SITE_AUTH_PASSWORD from .env
echo   Stop: Ctrl+C in this window
echo.

timeout /t 2 /nobreak >nul
start "" "http://localhost:3000/pvadeals"
call npm run dev

echo.
echo Server stopped.
pause
