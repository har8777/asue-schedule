@echo off
chcp 65001 >nul
title ASUE Schedule - network access

rem ---- Allow other computers on the LAN to open the site -----------------
rem Adds an inbound firewall rule for TCP 4000 (private and domain networks).
rem Requires administrator rights; the script elevates itself.

net session >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
  echo Requesting administrator rights...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

netsh advfirewall firewall delete rule name="ASUE Schedule 4000" >nul 2>&1
netsh advfirewall firewall add rule name="ASUE Schedule 4000" dir=in action=allow protocol=TCP localport=4000 profile=private,domain >nul
if "%ERRORLEVEL%"=="0" (
  echo Done: http://%COMPUTERNAME%:4000 is now reachable from the local network.
) else (
  echo Failed. Open Windows Defender Firewall - Advanced settings manually.
)
pause
