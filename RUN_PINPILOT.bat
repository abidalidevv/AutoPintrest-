@echo off
chcp 65001 >nul
title PinPilot AI
color 0B
cd /d "%~dp0"

echo ================================================================
echo                      PinPilot AI Launcher
echo ================================================================
echo.
echo [1/3] Checking environment requirements...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in PATH!
    echo Please install Node.js from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

where pnpm >nul 2>nul
if %errorlevel% neq 0 (
    echo [INFO] Using npx pnpm...
    set PNPM_CMD=npx pnpm
) else (
    set PNPM_CMD=pnpm
)

echo.
echo [2/3] Services starting:
echo       - Web GUI Dashboard: http://localhost:3000
echo       - API Swagger Docs:  http://localhost:4000/api/docs
echo       - Background Worker: Active (Crash Reconciler & Slot Planner)
echo.
echo [3/3] Opening browser automatically in 5 seconds...
start "" cmd /c "timeout /t 5 /nobreak >nul && start http://localhost:3000"

echo.
echo ================================================================
echo  PinPilot AI is LIVE! Press Ctrl+C in this window to stop.
echo ================================================================
echo.

call %PNPM_CMD% dev

if %errorlevel% neq 0 (
    echo.
    echo [Notice] PinPilot AI process stopped.
    pause
)
