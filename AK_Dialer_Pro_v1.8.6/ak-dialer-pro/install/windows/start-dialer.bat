@echo off
title AK Dialer Pro
cd /d "%~dp0\..\.."
where node >nul 2>nul || (echo Node.js 22 is not installed. Run install.ps1 first. & pause & exit /b)
echo Starting AK Dialer Pro on http://localhost:8080  (keep this window open)
start "" http://localhost:8080
node server\index.js
pause
