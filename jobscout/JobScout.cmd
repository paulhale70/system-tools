@echo off
rem Double-click to open JobScout. The first run installs and builds it.
setlocal
title JobScout
where node >nul 2>&1
if errorlevel 1 (
  echo JobScout needs Node.js 22.12 or later. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
node "%~dp0scripts\launch.mjs" %*
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)
