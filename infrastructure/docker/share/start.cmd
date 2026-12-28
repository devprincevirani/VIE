@echo off
rem Starts VIE. Run it again after an update, or after a change in settings.txt.
setlocal
cd /d "%~dp0"

docker info >nul 2>&1
if errorlevel 1 (
  set "problem=Docker is not running. Open Docker Desktop, wait until it is ready, and start again."
  goto stop
)
for /f %%i in ('docker version --format "{{.Server.Arch}}"') do set "arch=%%i"
if not "%arch%"=="@ARCH@" (
  set "problem=This file is for another kind of computer. Ask for the file for %arch%."
  goto stop
)
rem Too large a number for cmd, so only the part in units of 100 MB is compared.
for /f %%i in ('docker info --format "{{.MemTotal}}"') do set "memory=%%i"
if %memory:~0,-8% lss 55 (
  set "problem=Docker needs at least 6 GB of memory. README.txt explains how to change it."
  goto stop
)

set "loaded="
for /f %%i in ('docker image ls --quiet --filter "label=vie.version=@VERSION@"') do set "loaded=yes"
if not defined loaded (
  echo Loading VIE. This takes about a minute.
  docker load --quiet --input images.tar
  if errorlevel 1 (
    set "problem=The images could not be loaded. Check that the disk is not full, and unpack the file again."
    goto stop
  )
)
echo Checking the AI models. The first time, this downloads 3.1 GB.
docker compose --env-file settings.txt run --rm local-ai-model
if errorlevel 1 (
  set "problem=The AI models are not complete. Start again and it continues."
  goto stop
)
echo Starting VIE. This takes about a minute.
docker compose --env-file settings.txt up --detach --wait --remove-orphans
if errorlevel 1 (
  set "problem=VIE did not start. README.txt explains what to do (IF IT DOES NOT WORK)."
  goto stop
)
rem Removes the images of an older version.
docker image prune --force --filter label=vie.version >nul

for /f "tokens=2 delims=:" %%i in ('docker compose --env-file settings.txt port web 3001') do set "port=%%i"
echo.
echo VIE is ready: http://localhost:%port%
start "" "http://localhost:%port%"
pause
exit /b 0

:stop
echo.
echo %problem%
pause
exit /b 1
