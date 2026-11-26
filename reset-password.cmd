@echo off
chcp 65001 >nul
title ASUE Schedule - password reset

rem ---- Reset a password without deleting data -----------------------------
rem Without arguments: lists the users.
rem With arguments:    reset-password.cmd <username> <new password>

pushd "%~dp0"
if not exist "runtime\node.exe" goto no_runtime

"runtime\node.exe" --disable-warning=ExperimentalWarning reset-password.cjs %1 %2
popd
echo.
pause
exit /b 0

:no_runtime
echo runtime\node.exe is missing. Restore the runtime folder (see README.md).
popd
pause
exit /b 1
