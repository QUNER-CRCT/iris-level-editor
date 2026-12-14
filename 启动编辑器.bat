@echo off
cd /d "%~dp0"
start "IRIS Editor Server" cmd /c "python server.py 5599"
timeout /t 1 >nul
start "" http://localhost:5599/
