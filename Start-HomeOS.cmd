@echo off
setlocal
cd /d "%~dp0"
set "VB=%ProgramFiles%\Oracle\VirtualBox\VBoxManage.exe"
if not exist "%VB%" goto dashboard
"%VB%" showvminfo "HomeOS-HA" --machinereadable 2>nul | findstr /B "VMState=" | findstr /I "poweroff saved" >nul
if not errorlevel 1 "%VB%" startvm "HomeOS-HA" --type headless
:dashboard
curl.exe -fsS --max-time 3 http://127.0.0.1:4177/ >nul 2>nul
if errorlevel 1 (
 start "HomeOS server" /min node server.mjs
 timeout /t 2 /nobreak >nul
)
start "" "http://127.0.0.1:4177/"
endlocal
