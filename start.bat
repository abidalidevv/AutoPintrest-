@echo off
title PinPilot AI - Launcher
color 0A
cd /d "%~dp0"
set "NODE_OPTIONS="
set "npm_config_python="

if exist "PinPilot_Standalone\START_STANDALONE.bat" goto USE_STANDALONE
echo [ERROR] PinPilot_Standalone\START_STANDALONE.bat not found!
pause
exit /b 1

:USE_STANDALONE
echo Starting PinPilot AI (Zero-Install Standalone)...
call "PinPilot_Standalone\START_STANDALONE.bat"
exit /b %errorlevel%
