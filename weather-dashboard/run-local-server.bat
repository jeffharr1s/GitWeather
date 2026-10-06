@echo off
REM Serves this folder at http://localhost:8642 and opens it in your browser.
REM Running via a real http:// origin (instead of double-clicking the .html
REM file) makes browser Notification permissions and localStorage behave
REM reliably. Close this window to stop the server.
cd /d "%~dp0"
start "" http://localhost:8642/weather-dashboard.html
python -m http.server 8642
