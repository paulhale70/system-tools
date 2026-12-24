<#
.SYNOPSIS
    Create a Desktop (and optional Start Menu) shortcut that launches
    the System Tools app via dotnet.exe, side-stepping Smart App
    Control's refusal to run the unsigned SystemTools.Desktop.exe
    launcher stub.

.DESCRIPTION
    Windows 11's Smart App Control blocks unsigned PE binaries. The
    published SystemTools.Desktop.exe is a thin launcher stub that
    `dotnet publish --self-contained` writes; with SAC on it refuses
    to run, and `dotnet run` fails the same way because it invokes
    that stub. The managed DLL hosted by the system-installed (signed)
    dotnet.exe is allowed, so `dotnet exec SystemTools.Desktop.dll`
    starts the app cleanly.

    This script creates a .lnk shortcut on the user's Desktop that
    does exactly that - no console window flashes on launch (the
    shortcut's Target is dotnet.exe itself, which starts a GUI
    process and returns). Double-click the shortcut, SAC stays happy,
    the WPF window opens.

.PARAMETER DllPath
    Full path to SystemTools.Desktop.dll. If omitted, the script
    searches the current repo's Release and Debug build folders, then
    the script's own directory.

.PARAMETER DotnetPath
    Full path to dotnet.exe. If omitted, `where.exe dotnet` is used,
    then $env:ProgramFiles\dotnet\dotnet.exe.

.PARAMETER Name
    Shortcut file name (without .lnk). Default 'System Tools'.

.PARAMETER StartMenu
    Also create the shortcut under
    %APPDATA%\Microsoft\Windows\Start Menu\Programs\.

.EXAMPLE
    # From the repo root, after a Release build:
    .\desktop\Install-DesktopLauncher.ps1

.EXAMPLE
    # Point at a specific DLL and also pin a Start Menu entry:
    .\Install-DesktopLauncher.ps1 -DllPath 'C:\Apps\SystemTools\SystemTools.Desktop.dll' -StartMenu
#>

[CmdletBinding()]
param(
    [string]$DllPath,
    [string]$DotnetPath,
    [string]$Name = 'System Tools',
    [switch]$StartMenu
)

$ErrorActionPreference = 'Stop'

function Resolve-DllPath {
    param([string]$Explicit)

    if ($Explicit) {
        $full = (Resolve-Path -LiteralPath $Explicit -ErrorAction SilentlyContinue)
        if (-not $full) { throw "DllPath not found: $Explicit" }
        return $full.Path
    }

    $here = Split-Path -Parent $PSCommandPath
    $repoRoot = Split-Path -Parent $here   # <repo>\desktop -> <repo>

    $candidates = @(
        # Next to this script (published folder layout):
        (Join-Path $here 'SystemTools.Desktop.dll'),
        # Common build outputs from the repo root:
        (Join-Path $here 'bin\Release\net8.0-windows\win-x64\SystemTools.Desktop.dll'),
        (Join-Path $here 'bin\Release\net8.0-windows\SystemTools.Desktop.dll'),
        (Join-Path $here 'bin\Debug\net8.0-windows\win-x64\SystemTools.Desktop.dll'),
        (Join-Path $here 'bin\Debug\net8.0-windows\SystemTools.Desktop.dll'),
        # The single-file publish layout:
        (Join-Path $here 'bin\Release\net8.0-windows\win-x64\publish\SystemTools.Desktop.dll'),
        # If the script was invoked from the repo root:
        (Join-Path $repoRoot 'desktop\bin\Release\net8.0-windows\win-x64\SystemTools.Desktop.dll'),
        (Join-Path $repoRoot 'desktop\bin\Debug\net8.0-windows\win-x64\SystemTools.Desktop.dll')
    )

    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return (Resolve-Path -LiteralPath $c).Path }
    }

    throw @"
Could not find SystemTools.Desktop.dll.

Build the app first (from the repo root):
    dotnet build SystemTools.sln -c Release

Then re-run this script, or pass -DllPath <full-path-to-dll> yourself.
"@
}

function Resolve-DotnetPath {
    param([string]$Explicit)

    if ($Explicit) {
        if (-not (Test-Path -LiteralPath $Explicit)) {
            throw "DotnetPath not found: $Explicit"
        }
        return (Resolve-Path -LiteralPath $Explicit).Path
    }

    $found = (& where.exe dotnet 2>$null | Select-Object -First 1)
    if ($found -and (Test-Path -LiteralPath $found)) {
        return $found
    }

    $fallbacks = @(
        (Join-Path $env:ProgramFiles 'dotnet\dotnet.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'dotnet\dotnet.exe')
    )
    foreach ($f in $fallbacks) {
        if ($f -and (Test-Path -LiteralPath $f)) { return $f }
    }

    throw @"
Could not locate dotnet.exe. Install the .NET 8 runtime from
https://dotnet.microsoft.com/download/dotnet/8.0 or pass -DotnetPath.
"@
}

function New-Shortcut {
    param(
        [Parameter(Mandatory)][string]$Destination,
        [Parameter(Mandatory)][string]$Target,
        [Parameter(Mandatory)][string]$Arguments,
        [Parameter(Mandatory)][string]$WorkingDirectory,
        [string]$IconLocation,
        [string]$Description
    )

    $shell = New-Object -ComObject WScript.Shell
    try {
        $lnk = $shell.CreateShortcut($Destination)
        $lnk.TargetPath = $Target
        $lnk.Arguments = $Arguments
        $lnk.WorkingDirectory = $WorkingDirectory
        $lnk.WindowStyle = 1   # Normal
        if ($IconLocation) { $lnk.IconLocation = $IconLocation }
        if ($Description)  { $lnk.Description  = $Description  }
        $lnk.Save()
    } finally {
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell)
    }
}

$dll = Resolve-DllPath -Explicit $DllPath
$dotnet = Resolve-DotnetPath -Explicit $DotnetPath
$workDir = Split-Path -Parent $dll

# Prefer the app's own .exe for the icon (even with ApplicationIcon
# blank, WPF stamps a default Windows app icon); fall back to dotnet.exe.
$exePeer = Join-Path $workDir 'SystemTools.Desktop.exe'
$iconSource = if (Test-Path -LiteralPath $exePeer) { "$exePeer,0" } else { "$dotnet,0" }

$arguments = 'exec "{0}"' -f $dll
$description = 'System Tools Diagnostics - run diagnostics, view reports, analyze crash dumps.'

$targets = @(
    [PSCustomObject]@{
        Where    = 'Desktop'
        Folder   = [Environment]::GetFolderPath('Desktop')
    }
)
if ($StartMenu) {
    $targets += [PSCustomObject]@{
        Where  = 'Start Menu'
        Folder = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'Microsoft\Windows\Start Menu\Programs'
    }
}

foreach ($t in $targets) {
    $lnkPath = Join-Path $t.Folder "$Name.lnk"
    New-Shortcut -Destination $lnkPath `
                 -Target $dotnet `
                 -Arguments $arguments `
                 -WorkingDirectory $workDir `
                 -IconLocation $iconSource `
                 -Description $description
    Write-Host ("Created {0} shortcut: {1}" -f $t.Where, $lnkPath) -ForegroundColor Green
}

Write-Host ''
Write-Host 'Launches: ' -NoNewline
Write-Host ('"{0}" exec "{1}"' -f $dotnet, $dll) -ForegroundColor Cyan
Write-Host 'Working:  ' -NoNewline
Write-Host $workDir -ForegroundColor Cyan
Write-Host ''
Write-Host 'Double-click the shortcut to launch. Smart App Control stays happy because dotnet.exe is signed by Microsoft.'
