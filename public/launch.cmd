@echo off
rem VECTORLINE launcher. Double-click this file in the game folder.
rem It prefers a local web server (nice URLs for share links) and falls back
rem to opening index.html straight in your default browser when Node is missing.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto fallback
start "" cmd /c "npx --yes serve -l 4317 -s . >nul 2>nul & timeout /t 3 >nul & start "" http://localhost:4317/"
exit /b 0
:fallback
start "" "index.html"
exit /b 0
