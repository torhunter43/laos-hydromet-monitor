@echo off
cd /d "%~dp0"
echo Starting Laos Hydromet ^& Mekong Flood Monitor v2 at http://127.0.0.1:8765/
start "Laos Hydromet v2 Server" /min cmd /c "py -m http.server 8765 --bind 127.0.0.1 || python -m http.server 8765 --bind 127.0.0.1"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8765/"
