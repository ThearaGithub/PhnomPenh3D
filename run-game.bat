@echo off
setlocal
cd /d "%~dp0"
set PORT=8123
title Phnom Penh 3D

rem --- if the server is already running, just open the page
powershell -NoProfile -Command "try{(New-Object Net.Sockets.TcpClient).Connect('127.0.0.1',%PORT%);exit 0}catch{exit 1}" >nul 2>&1
if %errorlevel%==0 goto open

rem --- find a working Python
set PY=
python -c "import sys" >nul 2>&1 && set PY=python
if not defined PY ( py -3 -c "import sys" >nul 2>&1 && set PY=py -3 )
if not defined PY (
  echo.
  echo   Python was not found on this PC.
  echo   Install it from https://python.org and double-click this file again.
  echo.
  pause
  exit /b 1
)

echo Starting local server on port %PORT% ...
start "Phnom Penh 3D server" /min cmd /c "%PY% -m http.server %PORT%"
timeout /t 2 >nul

:open
start "" "http://127.0.0.1:%PORT%/index.html"
exit /b 0
