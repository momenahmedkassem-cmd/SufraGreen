@echo off
cd /d "%~dp0"
node --no-warnings server\index.js
if errorlevel 1 pause
