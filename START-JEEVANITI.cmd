@echo off
cd /d "%~dp0"
title Drishti Astrology Server
set "DRISHTI_PORT=8081"

for /f %%P in ('powershell -NoProfile -Command "$c=Get-NetTCPConnection -LocalPort %DRISHTI_PORT% -State Listen -ErrorAction SilentlyContinue ^| Select-Object -First 1; if($c){$p=Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $c.OwningProcess); if($p.Name -eq 'node.exe' -and $p.CommandLine -match 'server\.js'){[Console]::Write($p.ProcessId)}else{[Console]::Write('BLOCKED')}}"') do set "DRISHTI_EXISTING=%%P"

if defined DRISHTI_EXISTING (
  if /i "%DRISHTI_EXISTING%"=="BLOCKED" (
    echo Port %DRISHTI_PORT% is being used by another application.
    echo Close that application, then run this launcher again.
    pause
    exit /b 1
  )
  echo Restarting the existing Drishti server...
  powershell -NoProfile -Command "Stop-Process -Id %DRISHTI_EXISTING% -Force; Start-Sleep -Milliseconds 700"
)

echo Starting Drishti with personal birth-chart calculation...
echo.
echo Open this address in your browser: http://localhost:8081
echo Keep this window open while using the chatbot.
echo.
npm.cmd start
echo.
echo The server stopped. Press any key to close this window.
pause >nul
