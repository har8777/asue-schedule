@echo off
chcp 65001 >nul
title ASUE Schedule - network access

rem ---- Allow other computers on the LAN to open the site -----------------
rem Adds an inbound firewall rule for TCP 4000 (private and domain networks).
rem Requires administrator rights; the script elevates itself.

echo.
echo  ================================================================
echo   SECURITY WARNING
echo   This opens TCP 4000 to the local network over plain HTTP (no
echo   TLS). Login passwords and session tokens travel unencrypted and
echo   can be captured by other devices on the same network.
echo   Use only on a trusted network, or put the site behind an HTTPS
echo   reverse proxy (nginx / Cloudflare Tunnel) instead.
echo  ================================================================
echo.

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
