@echo off
setlocal
cd /d "%~dp0"

set "TREE_PORT=8000"

where py >nul 2>nul
if not errorlevel 1 goto use_py

where python >nul 2>nul
if not errorlevel 1 goto use_python

echo.
echo Python 3 was not found.
echo Install Python 3, then run this file again.
echo Or open the online version shared by the project owner.
echo.
pause
exit /b 1

:use_py
start "Christmas Tree Server" /min py -m http.server %TREE_PORT% --bind 127.0.0.1
goto open_browser

:use_python
start "Christmas Tree Server" /min python -m http.server %TREE_PORT% --bind 127.0.0.1
goto open_browser

:open_browser
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:%TREE_PORT%/"
exit /b 0
