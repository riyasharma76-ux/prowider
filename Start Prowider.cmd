@echo off
setlocal
title Prowider - keep this window open
cd /d "%~dp0" || goto failed
echo Starting Prowider. Keep this window open while using the app.
where node.exe >nul 2>&1
if errorlevel 1 set "PATH=%ProgramFiles%\nodejs;%PATH%"
node.exe --version || goto failed
node.exe -e "for(const p of ['next','react','pg','embedded-postgres','@embedded-postgres/windows-x64','lucide-react'])require.resolve(p)" >nul 2>&1
if errorlevel 1 (
  call npm.cmd ci --include=optional --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "node_modules\@embedded-postgres\windows-x64\native\bin\postgres.exe" (
  echo PostgreSQL did not install. Check free disk space and network access, then run this launcher again on Windows x64.
  goto failed
)
node.exe scripts\start-windows.mjs %*
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo Startup failed. Check the error above and ensure Node.js 24 is installed.
pause
exit /b 1

