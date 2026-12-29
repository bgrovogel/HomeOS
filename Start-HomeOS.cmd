@echo off
setlocal
cd /d "%~dp0"
set "VB=%ProgramFiles%\Oracle\VirtualBox\VBoxManage.exe"
rem HOMEOS_SKIP_VM and HOMEOS_BROWSER let the launcher test run without the VM or a real browser.
if "%HOMEOS_SKIP_VM%"=="1" goto dashboard
if not exist "%VB%" goto dashboard
"%VB%" showvminfo "HomeOS-HA" --machinereadable 2>nul | findstr /B "VMState=" | findstr /I "poweroff saved" >nul
if not errorlevel 1 "%VB%" startvm "HomeOS-HA" --type headless
:dashboard
set "TOKEN="
set "DATA=private"
if defined HOMEOS_DATA set "DATA=%HOMEOS_DATA%"
curl.exe -sS --max-time 3 -o nul http://127.0.0.1:4177/ >nul 2>nul
if errorlevel 1 (
 if exist "%DATA%\launch-token" del /q "%DATA%\launch-token"
 start "HomeOS server" /min node server.mjs
)
set "TRIES=0"
:wait
if exist "%DATA%\launch-token" goto read
set /a TRIES+=1
if %TRIES% geq 15 goto read
rem ping waits about a second even without a console, where timeout gives up at once.
ping -n 2 127.0.0.1 >nul
goto wait
:read
if exist "%DATA%\launch-token" set /p TOKEN=<"%DATA%\launch-token"
if defined HOMEOS_BROWSER (
 call "%HOMEOS_BROWSER%" "http://127.0.0.1:4177/?launch=%TOKEN%"
) else (
 start "" "http://127.0.0.1:4177/?launch=%TOKEN%"
)
endlocal
