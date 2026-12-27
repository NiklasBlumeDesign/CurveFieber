@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed for playing on several phones. Get it from https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules call npm install --omit=dev
start "" "http://localhost:4173/"
node server.js
pause
