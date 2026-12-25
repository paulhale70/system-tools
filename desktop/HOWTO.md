# How to use the System Tools desktop app

A guided tour of the Windows desktop app (`SystemTools.Desktop.exe`)
that ships in each release. Covers every tab, the keyboard and theme
behavior, the companion `analyze-dump.ps1` command-line tool, and the
common gotchas (SmartScreen, Smart App Control, WebView2, elevation).

Looking for how non-technical family members run a one-click report?
Send them `diagnostics/INSTRUCTIONS-FOR-USERS.md` instead.

---

## What the app does

- **Runs the collector** (`system-diagnostics.ps1`) with the switches
  you want, keeps a sidebar of every past run, and shows each report
  (`00-summary.html`) inline.
- **Compares two runs** so you can see what's changed since the last
  one went clean.
- **Analyzes crash dumps** — blue screens, hangs the OS recovered
  from, and app crashes — in plain English. Or pass it any `.dmp`
  someone emailed you.
- **Charts trends** across your history (Overview / History / Trends
  / Recurring) with the same web dashboard that lives in `web/`,
  served out of the `.exe`.
- **Manages plugins** (drop-in `.ps1` files the collector loads).
- **Schedules a weekly run** and checks for updates.

Everything runs locally. The only outbound call is a GitHub release
check and the Microsoft public symbol server during dump analysis.

---

## Getting the app on your PC

1. Download `SystemTools.Desktop.exe` from the latest
   [release page](https://github.com/paulhale70/System-tools/releases/latest).
2. Double-click it. The app is self-contained (~72 MB, .NET 8
   bundled); no install step.
3. On first launch the app unpacks its scripts to
   `%LOCALAPPDATA%\SystemTools\diagnostics\`.

### The SmartScreen "Windows protected your PC" dialog

If the build isn't code-signed (the public downloads aren't by
default), Windows shows a blue "protected your PC" dialog the first
time you run the exe.

- Click **More info**, then **Run anyway**.
- Or right-click the file → **Properties** → check **Unblock** →
  **OK**, then double-click as usual.

### Smart App Control blocked the exe ("An Application Control policy has blocked this file")

Some Windows 11 installs have Smart App Control (SAC) in enforcement
mode. Unsigned PE binaries are refused outright. Check with:

```powershell
Get-MpComputerStatus | Select-Object -ExpandProperty SmartAppControlState
```

If it says `On`, run the managed DLL through the system-installed
(signed) `dotnet.exe` instead of the launcher stub. The one-shot form:

```powershell
cd <where you saved the exe>
dotnet exec .\SystemTools.Desktop.dll
```

(If you only have the single-file `.exe`, extract once with
`.\SystemTools.Desktop.exe --extract .`, or build from source with
`desktop\build.bat`.)

For a double-clickable **System Tools** shortcut on your Desktop that
does the same thing, run `desktop\Install-DesktopLauncher.ps1` once:

```powershell
# From the repo root, after a Release build:
.\desktop\Install-DesktopLauncher.ps1

# Or point it at a specific DLL and pin a Start Menu entry too:
.\desktop\Install-DesktopLauncher.ps1 `
    -DllPath 'C:\Apps\SystemTools\SystemTools.Desktop.dll' `
    -StartMenu
```

The script creates a `.lnk` whose target is the signed system
`dotnet.exe` with `exec "<dll>"` as arguments, so Smart App Control
leaves it alone. No console window flashes on launch — `dotnet.exe`
starts the GUI process and returns.

The app detects this mode and does the right thing when you click
**Restart as administrator** on the Crash dumps banner.

---

## Layout at a glance

- **Sidebar** on the left: six tabs — Run, Dashboard, Diff, Crash
  dumps, Plugins, Settings — each with a Fluent icon.
- **Content area** on the right: the active tab.
- **Status bar** at the bottom: last status line, which also carries
  the live output of a long-running operation.
- **Title bar**: thin, modern, dark by default on dark Windows.

The whole app follows your Windows theme. Flip Settings →
Personalization → Colors between **Light** and **Dark** and the
running app repaints without a restart. On Windows 11 22H2 and later
the window uses Mica, so a tinted version of your desktop shows
through behind the chrome.

---

## Run tab

The default landing tab.

### Toolbar

| Control | What it does |
| --- | --- |
| **Run Diagnostics** | Starts `system-diagnostics.ps1`. Status bar shows live progress. |
| **Sanitize PII** | Redacts username, host name, profile path, MAC addresses and private IPs from every text file before zipping. Pass this when you plan to email the report. |
| **Include crash dumps** | Bundles `C:\Windows\Minidump\*.dmp` into the zip. Off by default so the zip stays small. |
| **Analyze kernel dump (slow)** | Runs `!analyze -v` against `C:\Windows\MEMORY.DMP` if one exists. Can take minutes; symbols download on first run. |
| **Network capture: N seconds** | Starts a `netsh trace` capture for N seconds (0 = off). Requires elevation. |
| **Task Manager sample: N seconds** | Collects Performance Counter samples for N seconds (0 = off). Default 5. |

### What a run looks like

1. Status bar shows "Starting system-diagnostics.ps1..." and then the
   collector's section headings as they run.
2. The History sidebar grows a new entry at the top with three
   pills: **OK** / **WARN** / **FAIL** counts.
3. When the run finishes, the right-hand pane renders the new run's
   `00-summary.html`.

### History sidebar

- Every past run (all the ones in `%USERPROFILE%\diagnostics-history.json`
  that have their report folder still on disk).
- Each row shows the date/time, the three count pills, and the
  project + host.
- Click any row to view that run's report. The embedded WebView2
  renders exactly what you'd see opening `00-summary.html` in Edge.

### Where reports land

By default, your Desktop (the real Windows desktop, including a
OneDrive-redirected one).

Override:

- `SYSTEMTOOLS_REPORTS_DIR` env var — write every run here (good
  for a Google Drive folder that syncs across your PCs).
- `-OutputRoot <path>` on the command line still wins over both.

If the reports folder isn't reachable when a run starts (an unmounted
cloud drive letter), the run falls back to your Desktop and the
summary notes it with a WARN.

---

## Dashboard tab

Hosts `web/index.html` inside the app. Same four sections the
standalone web dashboard has:

| Section | Shows |
| --- | --- |
| **Overview** | Total runs, OK / WARN / FAIL counts, per-host and per-project breakdown, newest-run card. |
| **History** | Searchable / filterable list with OK/WARN/FAIL count pills and a side panel that renders every verdict of the selected run. |
| **Trends** | Line chart of OK / WARN / FAIL over the last 20 runs. |
| **Recurring** | Top 25 WARN/FAIL verdicts ranked by frequency. |

The history is pushed in automatically and refreshed after every new
run. No file picker needed — the app already knows where your history
lives.

The Dashboard works offline: the libraries (Tailwind, Alpine, Chart.js)
are vendored and served from inside the exe.

---

## Diff tab

Compare any two recorded runs.

1. Pick an **Old run** and a **New run** from the two dropdowns.
2. Click **Compare**.
3. The text pane fills with the output of `diff-diagnostics.ps1`:
   what verdicts changed, what drivers moved versions, what new
   hotfixes showed up, what the event-log counts look like now, and
   which services or startup items appeared or disappeared.

Good for answering "what did I install last week that made things
worse?" or "did that driver update stick?"

---

## Crash dumps tab

The v1.6.0 feature. Analyze any crash dump on this PC — or any `.dmp`
someone sent you — and get a plain-English report.

### What gets listed

The left pane lists crash dumps from the last 90 days:

- **Blue screen** — `C:\Windows\Minidump\*.dmp`. Needs elevation
  to read.
- **Recovered hang** — `C:\Windows\LiveKernelReports\*.dmp`
  (black-screen recoveries, graphics-driver TDRs). Needs elevation.
- **App crash** — `%LOCALAPPDATA%\CrashDumps\*.dmp` and WER
  `.mdmp` / `.hdmp` files. No elevation required.

Each item shows when the dump was written, which **Kind** it is
(colored pill), the file name and its size.

### The "not elevated" banner

If the app isn't running as administrator, the blue-screen and hang
folders are off-limits — only the app-crash dumps show up. A yellow
banner at the top says so and offers **Restart as administrator**.
Click it, accept the UAC prompt, and the app relaunches elevated
(detects the `dotnet exec` SAC workaround too).

### Analyzing a dump

1. Click a dump in the list (or **Browse for a .dmp...** to pick
   any file).
2. Click **Analyze** (or double-click the row).
3. The first run downloads a few hundred MB of symbols from the
   Microsoft public symbol server — expect 2–5 minutes. Every run
   after that uses the local cache in `%TEMP%\SymbolCache`.
4. The report opens in the right pane: the verdict, the module at
   fault and who makes it (Windows, Intel, NVIDIA, your own app),
   the top of the stack, and the full debugger output underneath.

If the app isn't finding a Windows debugger, see the Troubleshooting
section below.

### Scan a folder on top of the standard locations

Click **Scan folder...** on the Crash dumps toolbar to walk any folder
recursively for `*.dmp` / `*.mdmp` / `*.hdmp` and show the results
alongside the standard sources. One-shot for the session; add
persistent scan folders in **Settings → Crash dumps → Extra scan
folders** and every refresh checks them.

Useful for:

- Dumps emailed into `Downloads` that never made it to a system folder.
- An app that writes to its own `CrashDumps` folder off the usual
  `%LOCALAPPDATA%\CrashDumps` path.
- A shared folder where someone collects dumps from other machines.

### Use your own symbol files

Symbols let the debugger name functions and modules by their real
names instead of "offset-into-nothing." Microsoft's public symbol
server covers Windows itself; add folders of `.pdb` files for a
vendor driver you're debugging or your own app via **Settings →
Crash dumps → Extra symbol folders**. Every **Analyze** from then on
passes those folders through to the debugger after the Microsoft
server.

### Standalone command-line use: `analyze-dump.ps1`

The same analysis, from PowerShell. Ships in `diagnostics\` and in
`%LOCALAPPDATA%\SystemTools\diagnostics\`.

```powershell
# List dumps on this PC, newest first
.\analyze-dump.ps1 -List

# Pick from that list interactively
.\analyze-dump.ps1

# Analyze a specific file
.\analyze-dump.ps1 C:\Users\me\Downloads\relative-laptop.dmp

# Analyze without opening the HTML page afterwards (scripting)
.\analyze-dump.ps1 <path> -NoOpen

# Scan one or more extra folders for dumps too (recursive)
.\analyze-dump.ps1 -List -ScanPath C:\Users\me\Downloads,D:\Dumps

# Resolve symbols against local PDB folders (added after the MS server)
.\analyze-dump.ps1 <path> -ExtraSymbolPath C:\Symbols\MyApp,C:\Symbols\VendorDriver
```

Writes a `DumpAnalysis-<timestamp>` folder next to your reports with
the HTML page and the raw debugger output. Use this for dumps larger
than 256 MB — those are skipped by the collector so your zip stays
emailable.

---

## Plugins tab

Diagnostic plugins are `.ps1` files dropped into
`%LOCALAPPDATA%\SystemTools\diagnostics\plugins\`. The collector
dot-sources every active plugin after section 10 of each run, so a
plugin can call `Add-Summary`, `Save-Text` and `Write-Section` just
like the built-in sections.

| Button | What it does |
| --- | --- |
| **Import...** | File picker; copies a `.ps1` into the plugins folder. |
| **Enabled checkbox** | Toggles `.ps1` ↔ `.ps1.disabled` so the collector skips disabled plugins. |
| **Delete** | Removes the selected plugin. |
| **Open folder** | Opens the plugins folder in File Explorer. |
| **Reload** | Re-reads the folder after you've edited files directly. |

See `diagnostics/plugins/sample-plugin.ps1` for the shape a plugin
should take.

---

## Settings tab

### Crash dumps

- **Extra scan folders** — persistent folders that the Crash dumps
  tab walks (recursively) on every refresh. Same `*.dmp` / `*.mdmp`
  / `*.hdmp` match as everywhere else.
- **Extra symbol folders** — folders of `.pdb` files added after
  the Microsoft public symbol server when the debugger runs. Point
  one at your project's build output to see function names from
  your own app in the stack traces.

Both lists persist to `%LOCALAPPDATA%\SystemTools\settings.json`.

### Weekly scheduled run

Register a Windows Scheduled Task that runs `system-diagnostics.ps1`
on a cadence you pick.

1. Check **Enabled**.
2. Pick a **Day** (Sunday–Saturday) and a **Time** (HH:MM, 24-hour).
3. Toggle **Sanitize PII in scheduled runs** if the output will be
   shared.
4. Click **Apply**.

The task runs as the current user, so it collects everything that
doesn't need elevation (no blue-screen dumps, no DISM, no network
capture — all documented in the summary).

### Updates

Checks `github.com/paulhale70/System-tools` for a newer release
version. The app also does a quiet background check at startup; if
one's available, the Settings card surfaces it with a one-click
jump to the release page.

Current version is shown alongside the latest version.

---

## Keyboard and accessibility

- **Tab** cycles sidebar nav entries. **Space** or **Enter**
  activates the focused tab.
- Buttons, text boxes and check boxes follow the standard WPF tab
  order inside each view.
- The sidebar nav buttons are `RadioButton`s styled as tabs, so
  screen readers announce "tab 1 of 6: Run" etc.

---

## Troubleshooting

### "We couldn't create the data directory" when the Dashboard or report loads

Pre-1.6.0 under `dotnet exec`, WebView2 tried to use its default
user-data folder next to `dotnet.exe` (Program Files), which it
can't write to. v1.6.0 pins the folder to
`%LOCALAPPDATA%\SystemTools\WebView2`. If you're running an older
build, upgrade or set the env var yourself:

```powershell
setx WEBVIEW2_USER_DATA_FOLDER "$env:LOCALAPPDATA\SystemTools\WebView2"
```

### "Windows Debugger not found" in the Crash dumps tab

Install one of:

- **WinDbg from the Microsoft Store** (recommended):
  `winget install Microsoft.WinDbg`
- The **Windows SDK "Debugging Tools for Windows"** feature
  (lighter, no Store).

The app finds all three. If you installed the Store WinDbg, the
first analysis copies ~135 MB of debugger binaries once to
`%LOCALAPPDATA%\SystemTools\windbg\` (Windows refuses to run
`cdb.exe` straight out of `WindowsApps`).

### "No crash dumps from the last 90 days" but I know I had a blue screen

Blue-screen and hang dumps live in `C:\Windows\Minidump` and
`C:\Windows\LiveKernelReports` — both admin-only. The banner at
the top of the tab offers **Restart as administrator**; click it.

If you're still elevated and see nothing, check the folders directly
in Explorer. Windows only writes Minidump files when configured to:
System Properties → Advanced → Startup and Recovery → **Settings** →
**Write debugging information: Small memory dump (256 KB)**.

### A run finished but the Dashboard still shows the old numbers

Dashboard refreshes after every run automatically. If it didn't,
click the **Dashboard** tab once to force a reload. The data source
is `%USERPROFILE%\diagnostics-history.json` (override with
`SYSTEMTOOLS_HISTORY_PATH`).

### The app opens then closes immediately

Likely a missing WebView2 runtime. Install it from
[Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)
(Evergreen Standalone Installer). Every up-to-date Win10/11 box
with Edge already has it.

### Theme didn't follow when I flipped Windows to dark

Confirm the Windows setting actually changed (sometimes Windows
takes a few seconds to broadcast `WM_SETTINGCHANGE`). If a tab's
background still looks wrong on v1.6.0+, that's a bug — please
file an issue with a screenshot.

---

## Where files live

| Path | What |
| --- | --- |
| `%LOCALAPPDATA%\SystemTools\settings.json` | App preferences (extra dump-scan folders, extra symbol folders). |
| `%LOCALAPPDATA%\SystemTools\diagnostics\` | Scripts unpacked from the exe (replaced on upgrade; your plugins folder is seeded once). |
| `%LOCALAPPDATA%\SystemTools\WebView2\` | WebView2 user data (cookies for the Dashboard's local libraries, cache). |
| `%LOCALAPPDATA%\SystemTools\windbg\` | Copied Store WinDbg (if used). |
| `%USERPROFILE%\Desktop\PC-<HOST>-Diagnostics-<time>\` | Each run's report folder and zip (or wherever `SYSTEMTOOLS_REPORTS_DIR` points). |
| `%USERPROFILE%\diagnostics-history.json` | Rolling last-100-runs history. Override with `SYSTEMTOOLS_HISTORY_PATH`. |
| `%TEMP%\SymbolCache\` | Microsoft debug symbols (shared with other debuggers). |

---

## Reporting issues

If something looks wrong:

1. Try **Run Diagnostics** with **Sanitize PII** checked. The
   resulting zip is safe to share.
2. Open an issue at
   [github.com/paulhale70/System-tools/issues](https://github.com/paulhale70/System-tools/issues)
   and attach the zip (or a link to it) plus a screenshot if the UI
   itself looks wrong.
