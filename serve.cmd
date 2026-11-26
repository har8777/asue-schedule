@echo off
chcp 65001 >nul
title ASUE Schedule

rem ---- Run the server without opening a browser --------------------------
rem Used by install-autostart.cmd. Open http://localhost:4000 to view the site.

pushd "%~dp0"
if not exist "runtime\node.exe" goto no_runtime
if not exist "dist\index.html" goto no_build

"runtime\node.exe" "tools\start.mjs" --no-open
set "CODE=%ERRORLEVEL%"
popd
exit /b %CODE%

:no_runtime
echo runtime\node.exe is missing. Restore the runtime folder (see README.md).
popd
exit /b 1

:no_build
echo dist\index.html is missing - the site was not built. See README.md.
popd
exit /b 1
