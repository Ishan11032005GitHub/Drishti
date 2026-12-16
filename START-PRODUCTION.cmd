@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-production.ps1"
if errorlevel 1 (
  echo.
  echo Production startup failed. Review the message above.
  pause
)
