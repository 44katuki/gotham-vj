@echo off
setlocal
pushd "%~dp0"
title GOTHAM VJ V3.0 - LOCAL SERVER (localhost:4444)
set "URL=http://localhost:4444/index.html"

echo.
echo   GOTHAM VJ V3.0 - 100%% OFFLINE LOCAL LAUNCHER
echo   Serving: %CD%
echo   URL:     %URL%
echo   Close this window when your VJ session ends.
echo.

if not defined GOTHAM_NO_BROWSER (
  start "" /b cmd /c "timeout /t 1 /nobreak >nul & explorer.exe %URL%"
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\local-server.ps1" -Root "%~dp0." -Port 4444
popd
endlocal
