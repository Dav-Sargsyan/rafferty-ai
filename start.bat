@echo off
title AI
cd /d "%~dp0"
chcp 65001 >nul
where node >nul 2>nul || (echo Node.js not found. Install it from https://nodejs.org & pause & exit /b 1)
node server.mjs --open
pause
