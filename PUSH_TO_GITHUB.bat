@echo off
chcp 65001 >nul
title Push PinPilot AI to GitHub
color 0A
cd /d "%~dp0"

echo ================================================================
echo           Pushing PinPilot AI to GitHub Repository
echo ================================================================
echo Remote URL: https://github.com/abidalidevv/AutoPintrest-
echo Branches:   master ^& main
echo.
echo If GitHub asks you to sign in, a browser window or prompt will open.
echo Please authorize or enter your GitHub credentials.
echo ================================================================
echo.

echo [1/2] Pushing branch 'master'...
git push -u origin master
if %errorlevel% neq 0 (
    echo [Notice] Trying with 'main' branch...
)

echo.
echo [2/2] Pushing branch 'main'...
git push -u origin main

echo.
echo ================================================================
echo Process finished! Check GitHub: https://github.com/abidalidevv/AutoPintrest-
echo ================================================================
echo.
pause
