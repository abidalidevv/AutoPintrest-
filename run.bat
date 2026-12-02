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
    echo Please install Node.js v20+ LTS from https://nodejs.org/
    pause
    exit /b 1
)

:: 2. Check pnpm
where pnpm >nul 2>nul
if %errorlevel% neq 0 (
    set "PNPM_CMD=npx pnpm"
) else (
    set "PNPM_CMD=pnpm"
)

:: 3. Install workspace dependencies if missing
if not exist node_modules (
    echo [SETUP] First run detected. Installing workspace dependencies...
    call %PNPM_CMD% install
    if %errorlevel% neq 0 (
        echo [ERROR] Dependency installation failed. Check internet connection.
        pause
        exit /b 1
    )
)

:: 4. Ensure .env exists
if not exist .env (
    echo [INFO] Creating .env file from .env.example...
    copy .env.example .env >nul
)

:: 5. Ensure Docker daemon & containers are running
echo [1/5] Checking Docker, PostgreSQL, and Redis services...
where docker >nul 2>nul
if %errorlevel% neq 0 goto SKIP_DOCKER

docker info >nul 2>nul
if %errorlevel% equ 0 goto START_CONTAINERS

echo [INFO] Docker daemon is not running yet. Attempting to start Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
    start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
) else if exist "%LocalAppData%\Docker\Docker Desktop.exe" (
    start "" "%LocalAppData%\Docker\Docker Desktop.exe"
) else if exist "%LocalAppData%\Programs\DockerDesktop\Docker Desktop.exe" (
    start "" "%LocalAppData%\Programs\DockerDesktop\Docker Desktop.exe"
)

set DOCKER_TRIES=0
:WAIT_DOCKER
docker info >nul 2>nul
if %errorlevel% equ 0 goto START_CONTAINERS
set /a DOCKER_TRIES+=1
if %DOCKER_TRIES% geq 30 (
    echo [WARN] Docker daemon did not respond within 60 seconds.
    echo [WARN] Please launch Docker Desktop manually if database connection fails.
    goto SKIP_DOCKER
)
echo [INFO] Waiting for Docker engine to become ready... %DOCKER_TRIES%/30
timeout /t 2 /nobreak >nul
goto WAIT_DOCKER

:START_CONTAINERS
echo [INFO] Starting PostgreSQL 16 and Redis 7 containers...
docker compose up -d
goto WAIT_PORTS

:SKIP_DOCKER
echo [INFO] Checking local PostgreSQL 5432 and Redis 6379 ports...

:WAIT_PORTS
echo [2/5] Waiting for PostgreSQL 5432 and Redis 6379 readiness...
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 30;$i++){ try{$p=New-Object Net.Sockets.TcpClient('127.0.0.1',5432);$p.Close();$r=New-Object Net.Sockets.TcpClient('127.0.0.1',6379);$r.Close();$ok=$true;break}catch{Start-Sleep -Seconds 1}}; if(-not $ok){ exit 1 }"
if %errorlevel% neq 0 (
    echo [ERROR] Could not reach PostgreSQL on port 5432 or Redis on port 6379!
    echo Please ensure Docker Desktop is running or local Postgres/Redis services are started.
    pause
    exit /b 1
)
echo [OK] PostgreSQL and Redis are online.

:: 6. Sync Prisma Client, Schema, and Seed Default Users
echo [3/5] Syncing Prisma client, schema, and starter data...
call %PNPM_CMD% db:generate
if %errorlevel% neq 0 (
    echo [ERROR] Prisma client generation failed!
    pause
    exit /b 1
)
call %PNPM_CMD% db:push
call %PNPM_CMD% db:seed

:: 7. Launch Browser Only After API and Web Respond Ready
echo.
echo [4/5] Starting PinPilot Full Stack Services:
echo       - Web Dashboard:     http://localhost:3000
echo       - Backend API:       http://localhost:4000/api/v1
echo       - Swagger API Docs:  http://localhost:4000/api/docs
echo       - Background Worker: Active
echo.
echo       Default Login Credentials:
echo       - Email:    owner@pinpilot.local
echo       - Password: OwnerSecret2026!
echo       - Admin:    admin@pinpilot.ai / PinPilotAdmin2026!
echo.
echo [5/5] Browser will open automatically once API and Web finish compiling...
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 90;$i++){ try{$a=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4000/api/v1/health' -TimeoutSec 2; $w=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/login' -TimeoutSec 2; if($a.StatusCode -eq 200 -and $w.StatusCode -eq 200){ Start-Process 'http://localhost:3000/login'; break }}catch{}; Start-Sleep -Seconds 2 }"

echo ================================================================
echo  PINPILOT AI IS STARTING! Keep this window open. Press Ctrl+C to stop.
echo ================================================================
echo.

call %PNPM_CMD% dev

echo.
echo [Notice] PinPilot AI process stopped.
pause
