@echo off
setlocal
chcp 65001 >nul
title Бюро — синхронизация индекса

set "WSL_DISTRO=Ubuntu"
set "PROJECT_DIR=/home/kyrylo/projects/pet/father-work/D_O_B"

echo ==================================================
echo   Бюро — синхронизация индекса заказчиков
echo ==================================================
echo Дистрибутив WSL: %WSL_DISTRO%
echo Каталог проекта: %PROJECT_DIR%
echo.

wsl.exe -d %WSL_DISTRO% --cd %PROJECT_DIR% bash scripts/sync-index.sh
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if %EXIT_CODE% equ 0 (
    echo [УСПЕХ] Синхронизация завершена успешно ^(код выхода: %EXIT_CODE%^).
) else (
    echo [ОШИБКА] Синхронизация завершилась с ошибкой ^(код выхода: %EXIT_CODE%^).
)
echo.

if /i not "%~1"=="--no-pause" pause
exit /b %EXIT_CODE%
