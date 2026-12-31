@echo off
rem Double-click to put a JobScout shortcut on the desktop. Run it again if you move this folder.
setlocal
set "JOBSCOUT_HOME=%~dp0"
powershell -NoProfile -Command "$ErrorActionPreference = 'Stop'; $app = $env:JOBSCOUT_HOME; $file = Join-Path ([Environment]::GetFolderPath('Desktop')) 'JobScout.lnk'; $link = (New-Object -ComObject WScript.Shell).CreateShortcut($file); $link.TargetPath = Join-Path $app 'JobScout.cmd'; $link.WorkingDirectory = $app; $link.IconLocation = (Join-Path $app 'build\icon.ico') + ',0'; $link.Description = 'Search, track and score job listings'; $link.Save(); Write-Host ('Created ' + $file)"
if errorlevel 1 echo The shortcut could not be created.
pause
