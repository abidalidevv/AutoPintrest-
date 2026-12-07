@echo off
chcp 65001 >nul
title Push PinPilot AI to GitHub
color 0A
cd /d "%~dp0"

echo ================================================================
echo           Pushing PinPilot AI to GitHub Repository
echo ================================================================
echo Target Repository: https://github.com/abidalidevv/AutoPintrest-
echo.
echo Choose an option:
echo [1] Push with Browser Login (Git Credential Manager)
echo [2] Push using GitHub Personal Access Token (PAT)
echo ================================================================
echo.

set /p CHOICE="Enter choice (1 or 2, default is 1): "

if "%CHOICE%"=="2" goto TOKEN_PUSH

:STANDARD_PUSH
echo.
echo [INFO] Pushing latest commits (HEAD) to branch 'main' and 'master'...
git push -u origin HEAD:main
if %errorlevel% neq 0 goto END
git push -u origin HEAD:master
goto END

:TOKEN_PUSH
echo.
echo Please generate a GitHub Token with 'repo' scope from:
echo https://github.com/settings/tokens
echo.
set /p TOKEN="Paste your GitHub Personal Access Token: "
if "%TOKEN%"=="" (
    echo [ERROR] No token entered!
    goto END
)
echo [INFO] Pushing branches using your token...
git push https://abidalidevv:%TOKEN%@github.com/abidalidevv/AutoPintrest-.git HEAD:main --force
git push https://abidalidevv:%TOKEN%@github.com/abidalidevv/AutoPintrest-.git HEAD:master --force
goto END

:END
echo.
if %errorlevel% equ 0 (
    echo ================================================================
    echo  SUCCESS! Verify on GitHub: https://github.com/abidalidevv/AutoPintrest-
    echo ================================================================
) else (
    echo ================================================================
    echo  Push was not completed. Please check your credentials or network.
    echo ================================================================
)
echo.
pause
