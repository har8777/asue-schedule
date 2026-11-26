@echo off
chcp 65001 >nul

rem ---- Start the site automatically at Windows logon ---------------------
rem Usage:  install-autostart.cmd          -> enable
rem         install-autostart.cmd remove   -> disable

set "TASK_NAME=ASUE Schedule"
set "SCRIPT=%~dp0serve.cmd"

if /i "%~1"=="remove" (
  schtasks /delete /tn "%TASK_NAME%" /f >nul 2>&1
  echo Autostart disabled.
  pause
  exit /b 0
)

schtasks /create /tn "%TASK_NAME%" /tr "\"%SCRIPT%\"" /sc onlogon /rl limited /f >nul
if "%ERRORLEVEL%"=="0" (
  echo Autostart enabled: the server starts whenever you log in to Windows.
  echo Site: http://localhost:4000
) else (
  echo Could not create the scheduled task. Try running as administrator.
)
pause
