@echo off
chcp 65001 >nul
title PinPilot AI - Local Live Server
color 0A
cd /d "%~dp0"

echo ================================================================
echo                     PINPILOT AI LAUNCHER
echo ================================================================
echo.

:: 1. Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in PATH!
    echo Please install Node.js (v20+ LTS) from https://nodejs.org/
    pause
    exit /b 1
)

:: 2. Check pnpm
where pnpm >nul 2>nul
if %errorlevel% neq 0 (
    set PNPM_CMD=npx pnpm
) else (
    set PNPM_CMD=pnpm
)

:: 3. Ensure .env exists
if not exist .env (
    echo [INFO] Creating .env file from .env.example...
    copy .env.example .env >nul
)

:: 4. Check and start Docker containers (PostgreSQL & Redis)
echo [1/4] Checking PostgreSQL and Redis services...
where docker >nul 2>nul
if %errorlevel% equ 0 (
    echo [INFO] Starting PostgreSQL and Redis via Docker Compose...
    docker compose up -d
) else (
    echo [WARN] Docker command not found. Ensuring local PostgreSQL (5432) and Redis (6379) are running...
)

:: 5. Sync Prisma database schema
echo [2/4] Verifying database schema with Prisma...
call %PNPM_CMD% db:generate >nul 2>&1

:: 6. Launch Services
echo.
echo [3/4] Starting PinPilot Full Stack Services:
echo       - Web Dashboard:     http://localhost:3000
echo       - Backend API:       http://localhost:4000
echo       - Background Worker: Active (Queues: generation, publishing, analytics)
echo.
echo       Default Login Credentials:
echo       - Email:    owner@pinpilot.local
echo       - Password: PinPilot2026!
echo.
echo [4/4] Opening browser automatically in 6 seconds...
start "" cmd /c "timeout /t 6 /nobreak >nul && start http://localhost:3000"

echo ================================================================
echo  PINPILOT AI IS LIVE! Press Ctrl+C in this window to stop.
echo ================================================================
echo.

call %PNPM_CMD% dev

if %errorlevel% neq 0 (
    echo.
    echo [Notice] PinPilot AI process stopped.
    pause
)
