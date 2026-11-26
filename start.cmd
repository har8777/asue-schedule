@echo off
chcp 65001 >nul
title ASUE Schedule

rem ---- Launch the schedule site ------------------------------------------
rem This file is pure ASCII on purpose: cmd.exe mangles non-ASCII batch files
rem and cannot use a UNC path as its working directory. All Armenian text is
rem printed by tools/start.mjs, and pushd maps the network path to a drive.

pushd "%~dp0"
if not exist "runtime\node.exe" goto no_runtime
if not exist "dist\index.html" goto no_build

"runtime\node.exe" "tools\start.mjs"
set "CODE=%ERRORLEVEL%"
popd
if not "%CODE%"=="0" (
  echo.
  echo   Server stopped with code %CODE%.
  pause
)
exit /b %CODE%

:no_runtime
echo.
echo   runtime\node.exe is missing. Restore the runtime folder (see README.md).
echo.
popd
pause
exit /b 1

:no_build
echo.
echo   dist\index.html is missing - the site was not built. See README.md.
echo.
popd
pause
exit /b 1
