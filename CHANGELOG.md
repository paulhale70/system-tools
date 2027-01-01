# Changelog

All notable changes to this repository will be documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### app/

- **New: interactive desktop app**, built like the Family History app: one
  page installed from the Claude desktop app. Live progress while a
  diagnostic runs, live system use, findings tracked across runs with a fix
  and an action for each, in-app reports and files, compare, crash dumps,
  plugins and the weekly run. Fixes tab (repair Windows files, network,
  clock, temporary files), Storage tab (what fills a drive) and Startup
  tab (programs that start with Windows). Bug report tab exports a zip or
  a prefilled GitHub issue with personal details hidden. Timeline tab
  (crashes beside updates and drivers), Hardware tab (drive wear, battery,
  memory), a tray icon with alerts, reports opened from other PCs' zips, and
  a plain-words explanation from Claude on request. Pages grouped into six
  sections with one overall status on Home. Security, backup, internet and
  "why is it slow" checks, app updates through winget, a list of changes
  with undo, and a self-test. Now named **pahate-overwatch**, with a Network
  section ported from homenet: who's home, Wi-Fi, Bluetooth, connection
  health, a room-by-room survey with floor plans, and packet capture. A crash
  and update solver, internet use by program, an outage log, device
  identification, forecasts for drives and batteries, and a weekly summary. Shows which folders
  grew, logs what keeps the processor busy, and says two weeks later whether
  a fix helped. Compares Wi-Fi adapters, tracks how long Windows takes to
  start, and saves drivers so a bad one can be undone. Name, color and sections can be chosen in Settings. Shares
  its engine, history and settings with the `.exe`.
- **New: public edition, Rigkeeper**, built with `app/build-public.mjs`. A
  first-run setup, with network scanning and administrator features off
  until switched on.

## [1.6.0] - 2026-12-24

Analyze any crash dump and get a plain-English explanation: blue
screens, recovered hangs, app crashes, or a `.dmp` someone sent you.
A dedicated Crash dumps tab lists them, Analyze (or double-click)
shows the report in-app; a standalone `analyze-dump.ps1` covers the
same ground from the command line. The app also gets a Fluent-ish
visual refresh with first-class dark mode.

### diagnostics/

- **New: `analyze-dump.ps1`** analyzes any crash dump and explains it
  in plain English: blue screens, recovered hangs (LiveKernelReports),
  app crashes (`%LOCALAPPDATA%\CrashDumps`, WER `.mdmp` / `.hdmp`), or
  a `.dmp` someone sends you. It writes an HTML report with the
  verdict, the advice, the module at fault and who makes it (Windows,
  Intel, ...), the top of the stack, and the full debugger output.
  `-List` shows the dumps on this PC; with no arguments it lets you
  pick one.
- The collector now analyzes app crash dumps too (up to 3 from the
  last 30 days), not only blue screens and live dumps, and its summary
  lines say what crashed and where. .NET crashes name the exception
  type.
- **Fix: the Store WinDbg wasn't found without elevation.** The
  `WindowsApps` folder can't be listed by a normal user, so dump
  analysis said "debugger not installed". It now asks Windows for the
  package's install path, and reuses an earlier copy as a fallback.
- **Fix: dump analysis walked the DriverStore recursively on every
  module lookup.** `C:\Windows\System32\DriverStore\FileRepository`
  holds tens of thousands of files on a loaded laptop; a run that
  analyzed nine dumps could add several minutes with no visible
  progress. Results are now cached per filename for the whole run,
  and the recursion is skipped entirely for non-`.sys` names
  (DriverStore only holds driver payload).
- Harden `Invoke-DumpAnalysis` against an `$script:EXCEPTION_HINTS`
  entry without a `:` separator: the trailing `Substring(0, 1)` call
  no longer throws on an empty advice string.
- `analyze-dump.ps1` gains `-ScanPath <path[]>` for extra folders to
  walk for dumps (recursive, same `-Days` cutoff) and
  `-ExtraSymbolPath <path[]>` for PDB folders added after the
  Microsoft public symbol server. Both pass straight through to
  `Get-CrashDumpFiles` / `Invoke-DumpAnalysis`.
- `system-diagnostics.ps1` top-level gains `-ExtraSymbolPath`,
  plumbed through `Invoke-SystemDiagnostics` into the dump section
  so the collector's own analyses can also see your extra symbols.

### desktop/

- **New Crash dumps tab**: the dumps on this PC from the last 90 days,
  Analyze (or double-click), Browse for any `.dmp`, Cancel, and the
  report shown in the tab. When the app isn't elevated it says which
  dumps may be hidden and offers to restart as administrator.
- **Visual restyle** towards a Fluent-ish, Windows-11-feel modern UI.
  - Split the theme palette into `Themes/Light.xaml` and
    `Themes/Dark.xaml`; `App.xaml.cs` reads
    `HKCU\...\Personalize\AppsUseLightTheme` at startup and loads the
    matching one. All brushes are `DynamicResource` bindings so the
    whole app repaints with the chosen theme.
  - New `Themes/Controls.xaml` ships modern styles for `Window`,
    `Button` (secondary by default, with `PrimaryButton` and
    `SubtleButton` opt-ins), `TextBox`, `CheckBox`, and the sidebar
    `NavButton` (rounded, accent indicator bar, hover state). All
    with proper hover / pressed / focus / disabled visuals.
  - Typography moved to `Segoe UI Variable` where available.
  - Legacy brush keys (`BgBrush`, `PanelBrush`, `BorderBrush`,
    `TextBrush`, `MutedBrush`, `AccentBrush`, `OkBrush`, `WarnBrush`,
    `FailBrush`) retained so every existing View paints correctly
    without needing changes.
  - `MainWindow` sidebar widened to 210 px for the new padding;
    header subtitle sits at the right edge; status bar padding
    bumped.
  - Sidebar nav items now show **Segoe Fluent Icons** glyphs
    (falling back to Segoe MDL2 Assets on older Windows 10 images):
    Play / BIDashboard / DiffSideBySide / Bug / Puzzle / Settings.
    Glyph color follows row state (muted at rest, text on hover,
    accent on the selected row).
  - **Mica backdrop and immersive dark title bar** on Windows 11
    22H2+ via `DwmSetWindowAttribute`. Silently no-ops on older
    Windows 10 and pre-22H2 builds — those get the classic title
    bar they'd get today. New helper lives in
    `Services/SystemBackdrop.cs`; `MainWindow` applies it in
    `OnSourceInitialized`.
  - **Live theme switching**: `MainWindow` hooks `WM_SETTINGCHANGE`
    with `lParam == "ImmersiveColorSet"` and re-swaps the merged
    palette dictionary plus the DWM dark title bar attribute. Flip
    Windows between light and dark in Settings and the running app
    repaints without a restart.
  - Dark accent brightened from `#7E82F0` to `#9398F4` so the Run
    button reads stronger against the dark panel; matching hover
    and pressed shades shifted up with it.
  - **Fix: live theme switching only repainted the chrome.** Every
    view bound brushes via `StaticResource`, which resolves once at
    load time and never re-reads when the merged palette dictionary
    is swapped. Flipping Windows light/dark at runtime left the
    content area (Run, Dashboard, Diff, Crash dumps, Plugins,
    Settings) in the startup theme. All six views now use
    `DynamicResource` for palette keys.
  - **Fix: hardcoded pastel pills and banners were illegible in
    dark mode.** The Crash dumps "not elevated" banner and Kind
    pill, the Run tab's OK/WARN/FAIL count pills, and the Plugins
    grid alternating-row background all hardcoded light pastels.
    New `OkSurfaceBrush`, `WarnSurfaceBrush`, `FailSurfaceBrush`,
    `AccentSurfaceBrush` and `AltRowBrush` tokens are defined
    per-theme.
  - **Fix: "Restart as administrator" shut the app down into a
    `dotnet.exe` help dialog** when the app was launched via
    `dotnet exec SystemTools.Desktop.dll` (the Smart App Control
    workaround). `DumpsViewModel.RestartAsAdmin` now detects the
    `dotnet.exe` host and re-launches with `exec <assembly>.dll`.
- **New Crash dumps toolbar button, "Scan folder..."**: pick any
  folder and the tab walks it recursively for `*.dmp` / `*.mdmp` /
  `*.hdmp`, in addition to the standard Windows locations. One-shot
  for the session; for persistent sources use Settings.
- **New Settings section, "Crash dumps":** two folder-list editors
  with Add folder.../Remove buttons.
  - **Extra scan folders** — followed on every Crash dumps refresh.
  - **Extra symbol folders** — passed to the debugger on every
    Analyze, so PDBs for your own apps or a vendor driver are
    resolved alongside the Microsoft public symbols.
- Settings now persist to `%LOCALAPPDATA%\SystemTools\settings.json`
  (new `AppSettings` service). Only the two new lists live there so
  far; the schedule and update settings still read from their
  current sources.

### Known gaps

- **Kernel and live-dump parsing is not yet re-validated.** The 1.4.1
  logic for blue-screen and `LiveKernelReports` dumps was moved into
  the shared `Invoke-DumpAnalysis` function in #8 without an available
  kernel dump to run against. The branching is unchanged in shape, but
  the next real BSOD or live dump is the first end-to-end test.

## [1.5.0] - 2026-11-11

Reports and trend history can live in a synced folder, and a code
review's worth of diagnostics fixes: long event messages, the trend
history, the app crash count, `-Sanitize`, the family `.bat` flow and
the diff tool. The Media Inventory app moved to its own repository.

### diagnostics/

- **Fix: trends never compared runs.** On Windows PowerShell 5.1,
  `ConvertFrom-Json` emits a JSON array as one object, so
  `@($raw | ConvertFrom-Json)` turned the whole history file into a
  single "run". The summary always said "Total recorded runs: 1" with
  every timestamp jammed into "first", the project/host filters matched
  everything, and new / resolved / recurring verdicts were never shown.
  Fixed in `system-diagnostics.ps1` (`Get-RunTrends`) and
  `trends-diagnostics.ps1`. The history file itself was always written
  correctly, so past runs show up in trends straight away.
- Reports can go somewhere other than the Desktop: set the
  `SYSTEMTOOLS_REPORTS_DIR` environment variable (for example to a
  Google Drive folder) and `system-diagnostics.ps1` writes there by
  default. `-OutputRoot` still wins. Unset, nothing changes, so
  `run-diagnostics.bat` on family machines still leaves the zip on the
  Desktop.
- If the reports folder can't be written when a run starts (for
  example a Google Drive letter that isn't mounted yet), the report
  goes to the Desktop with a WARN in its summary, instead of no report
  at all.
- `SYSTEMTOOLS_HISTORY_PATH` moves the trend history file. The
  collector, `trends-diagnostics.ps1` and the desktop app all honour it.
- **Fix: long event-log messages were dropped.** Messages were cut to
  500 characters using their length *before* whitespace was collapsed,
  which threw on long multi-line events (crashes, BSODs) and left them
  blank in `05-events-*.csv`, `05-bugchecks.csv` and
  `05-app-crashes.csv`.
- **Fix: a failed read wiped the trend history.** If the history file
  was locked or unreadable, the run replaced it with just itself. Now a
  locked file is retried and then left alone, an invalid one is kept as
  `.unreadable-<time>`, and writes go through a temp file.
- **App crash count is real crashes only.** The summary counted every
  Windows Error Reporting and .NET Runtime event, so 8 crashes showed up
  as "192 app crash/hang events". It now counts Application Error 1000,
  Application Hang 1002 and .NET Runtime 1026, and names the top apps.
  `05-app-crashes.csv` still has everything.
- **`-Sanitize` fixes.** The copied `Report.wer` files weren't redacted.
  The user name was replaced before the profile path, so the profile
  rule never matched. Names were replaced inside other words, so a
  user called "al" turned "Installed" into "Inst<USER>led".
- Run from `%TEMP%` (the `run-diagnostics.bat` flow), the project-files
  step no longer fingerprints every file in `%TEMP%`. Without a git
  checkout above the script it's skipped.
- `run-diagnostics.bat` finds the zip on the real Desktop, including a
  OneDrive-redirected one, and only picks a zip from the last 3 hours.
  Before, it looked in `%USERPROFILE%\Desktop` and could copy nothing,
  or an old zip's path. (Copies of the `.bat` already sent out keep the
  old behaviour; send a fresh copy.)
- `diff-diagnostics.ps1`:
  - **Fix:** the Disks section always said the reports differed.
  - Drivers that share a name (several "Generic USB Hub"s) no longer
    show version changes that didn't happen.
  - Comparing zips no longer leaves extracted copies in `%TEMP%`, and
    the default output goes next to the newer zip instead of into a
    temporary folder.

### Repository

- `SystemTools.sln` at the root, so the app opens and builds from the
  top level (`dotnet build SystemTools.sln`).
- `.editorconfig` records the existing conventions (UTF-8 BOM + CRLF
  for PowerShell, CRLF for batch files, LF for Markdown, 4-space
  indent).
- Root README gains a layout section and notes that
  `diagnostics/system-diagnostics.ps1` must stay put, because emailed
  copies of `run-diagnostics.bat` download it from that path.
- **Media Inventory Scanner moved to its own repository**,
  [paulhale70/media-inventory](https://github.com/paulhale70/media-inventory),
  with its full history. `media-inventory/` is gone from this repo, and
  the Python-only entries left `.gitignore`, `.gitattributes` and
  `.editorconfig`. Its diagnostics wrapper now finds
  `system-diagnostics.ps1` on its own (a sibling `system-tools`
  checkout, the app's unpacked copy, or a download from `main`).
- Fix two control characters in the README and CHANGELOG where `\b` and
  `\a` in a path had been turned into backspace and bell.

## [1.4.1] - 2026-10-20

Crash-dump analysis works for the first time. Tested against real
LiveKernelReports dumps on a Windows 11 machine with the Store WinDbg.

### diagnostics/

- **Fix: `!analyze` never ran.** The command batch started with
  `.sympath+ <path>;.reload -f;!analyze -v;...`, and `.sympath` takes the
  rest of the line as the path, so every later command was read as one
  more symbol folder. The symbol path now goes in cdb's `-y` option.
- **Fix: the Store WinDbg could not be used.** Windows refuses to start
  `cdb.exe` from `WindowsApps` ("Access is denied", even elevated), and
  it was the first debugger the script tried. Debuggers that run in place
  (Windows SDK, legacy Debugging Tools) are now preferred; the Store
  WinDbg's debugger folder (~135 MB) is copied once per version to
  `%LOCALAPPDATA%\SystemTools\windbg\` and run from there.
- **Fix: failures were reported as success.** A dump the debugger could
  not open still counted toward `[OK] Analyzed N dump(s)`; it now gets a
  WARN with the reason, and the OK line only counts real analyses.
- **Fix: run trends errored on every run.** `Get-RunTrends` had a
  parameter named `$Host`, PowerShell's read-only automatic variable
  (`VariableNotWritable`); renamed to `$HostName`.
- Recent `C:\Windows\LiveKernelReports` dumps (under 256 MB) are analyzed
  too. They record hangs Windows recovered from, so they are reported as
  WARN and marked "(live dump)", with their own fix hint instead of the
  kernel-crash one.
- Plain-English hints for graphics and live-dump codes 0x117, 0x141,
  0x15C, 0x1A8 and 0x1B8.
- The kernel-crash fix hint now matches identified bug-checks
  ("bugcheck 0x7E", which it missed before) and no longer matches live
  dumps.
- `TOOL_VERSION` 1.4.1; DIAGNOSTICS.md documents the dump sources and
  debugger options.

## [1.4.0] - 2026-10-19

One tool instead of three: `desktop/`, `diagnostics/` and `web/` now
ship together as a single `SystemTools.Desktop.exe`.

### desktop/

- **Scripts bundled into the .exe.** The diagnostics scripts and the
  sample plugin are embedded resources, unpacked to
  `%LOCALAPPDATA%\SystemTools\diagnostics\` on start (core scripts are
  refreshed when they differ; the plugins folder is only seeded once).
  No more copying a `diagnostics\` folder next to the `.exe`.
- Script lookup now walks up from the `.exe` for a `diagnostics\`
  folder, then falls back to the bundled copy. This also fixes the dev
  layout path, which pointed one folder short once the build gained a
  `win-x64` RuntimeIdentifier. `%USERPROFILE%\bin` is no longer searched.
- **New Dashboard tab** hosting `web/index.html` in WebView2. The page
  and its libraries are served from embedded resources (CDN requests
  are answered from vendored copies), so it works offline, and the
  history is pushed in automatically and refreshed after every run.
- **Trends tab removed** (the Dashboard has Trends and Recurring), and
  with it the ScottPlot dependency; the published `.exe` drops from
  ~77 MB to ~72 MB.
- **Fix: the app crashed on startup** (`Cannot find resource named
  'InvertedBoolToVis'`). The converters lived in `MainWindow.Resources`,
  which views' StaticResource lookups cannot see; they moved to
  `App.xaml`.
- Sidebar tabs switch on `Checked` instead of `Click`, so keyboard and
  accessibility tools can change tabs too.
- `HistoryReader` accepts a history file holding a single object (see
  the diagnostics fix below).
- Assembly version bumped to 1.4.0.

### web/

- **Fix: the page never displayed.** `x-cloak` sat on `<body>`, outside
  the Alpine component, so it was never removed and the body stayed
  `display:none`. It now sits on the component root.
- Embedded mode: inside WebView2 the page hides its header and file
  picker, asks the host for data, and renders what it sends.
- Library copies in `web/vendor/` (Tailwind 3.4.16, Alpine 3.13.5,
  Chart.js 4.4.1); the Tailwind URL is pinned to match.
- A history file holding a single object is accepted.

### diagnostics/

- **Fix:** after the very first run, `diagnostics-history.json` was
  written as a bare object instead of an array (`ConvertTo-Json`
  unrolls a one-item pipeline), which the GUI and dashboard rejected.
  It is now always an array.
- `TOOL_VERSION` 1.4.0.

## [1.3.0] - 2026-06-15

### diagnostics/

- **WinDbg integration for crash-dump analysis.** The
  `Crash dump auto-analysis` section (renamed to
  `WinDbg crash dump analysis`) is now a full debugger workflow
  instead of a single `!analyze -v` call.
  - Broader debugger discovery: new WinDbg (Microsoft Store),
    classic WinDbg, Windows SDK 10/11 Debugging Tools, and the
    legacy "Debugging Tools for Windows" location.
  - Microsoft public symbol server
    (`https://msdl.microsoft.com/download/symbols`) is wired in
    with a local cache at `%TEMP%\SymbolCache` (override with
    `-DumpSymbolCache <path>`). First run downloads the symbols
    it needs; subsequent runs are fast.
  - Extended command batch:
    `.sympath+ ...; .reload -f; !analyze -v; lmt; kn 20; q`.
    Adds a loaded-module list with timestamps and a 20-frame
    stack trace to every dump.
  - **Plain-English hints for known bug-check codes.** The report
    now says "*Dump abc.dmp - bugcheck 0x7E module=nvlddmkm -
    SYSTEM_THREAD_EXCEPTION_NOT_HANDLED: system-thread exception,
    usually a driver.*" instead of just dumping the raw output.
    Covers the ~30 most common codes (IRQL_NOT_LESS_OR_EQUAL,
    PAGE_FAULT_IN_NONPAGED_AREA, DPC_WATCHDOG_VIOLATION,
    VIDEO_TDR_ERROR, WHEA_UNCORRECTABLE_ERROR, and so on).
  - Auto-verdicts extract `BUGCHECK_CODE`, `MODULE_NAME`,
    `PROCESS_NAME`, and `FAILURE_BUCKET_ID` and surface them in
    `00-SUMMARY.txt` and the HTML report.
  - When `cdb.exe` is missing the report writes friendly
    install instructions (`winget install Microsoft.WinDbg` or the
    Windows SDK).
- New `-AnalyzeKernelDump` switch to also analyze
  `C:\Windows\MEMORY.DMP` (off by default; slow).
- New `-DumpSymbolCache` parameter.

### desktop/

- **Run** tab gains an "Analyze kernel dump (slow)" checkbox
  next to the existing crash-dump controls. Forwards as
  `-AnalyzeKernelDump` to the collector.
- `DiagnosticsRunner.Options` grows `AnalyzeKernelDump`.
- Assembly version bumped to 1.3.0.

### media-inventory/

- `app-diagnostics.ps1` gains `-AnalyzeKernelDump` and forwards
  it through.

## [1.2.0] - 2026-06-10

### diagnostics/

- **Task Manager snapshot** captured on every run. Adds two new
  files to the report:
  - `08-taskmgr-counters.csv` - `Get-Counter` samples of Processor
    Time, Available MBytes, Committed Bytes %, PhysicalDisk % Time,
    Disk Read/Write Bytes/sec, and Network Interface Bytes/sec at
    1-second intervals.
  - `08-taskmgr-processes.csv` - top 30 processes ranked by CPU
    delta over a short window (name, PID, CPU %, working set,
    thread and handle counts, start time, path).
- New `-PerfSampleSeconds N` parameter (default `5`, `0` to skip)
  controls the counter sample duration.
- Summary auto-flags: **WARN** when average CPU > 80% during the
  sample, when free memory dips below 500 MB, when committed
  memory exceeds 90%, or when any single process burned > 50% CPU
  during the window.
- Falls back gracefully on non-English Windows where counter paths
  are localized (records a WARN in the summary and skips the CSV).

### desktop/

- **Run** tab gains a "Task Manager sample: N seconds (0 = off)"
  input beside the existing Network capture control. Value is
  forwarded to `system-diagnostics.ps1` as `-PerfSampleSeconds`.
- `DiagnosticsRunner.Options` grows a `PerfSampleSeconds` field
  (default 5).
- Assembly version bumped to 1.2.0.

### media-inventory/

- `app-diagnostics.ps1` gains `-PerfSampleSeconds` and forwards it
  through to `Invoke-SystemDiagnostics`.

## [1.1.0] - 2026-06-04

### web/ (new)

First release of the standalone HTML SPA dashboard for browsing
diagnostics history.

- One-file `index.html` with no build, server, or install. Open in
  any modern browser; works on Windows, macOS, Linux, and mobile.
- Drag-and-drop or file-picker load of
  `%USERPROFILE%\diagnostics-history.json` (or any compatible JSON
  array). Loaded state cached in `localStorage` so a refresh keeps
  the data; one-click Clear wipes the cache.
- Sidebar navigation with four tabs:
  - **Overview** - totals (Runs / OK / WARN / FAIL), per-host and
    per-project breakdowns, latest-run card.
  - **History** - filterable / searchable list of every run with
    OK/WARN/FAIL count pills, plus a side panel that renders all
    verdicts of the selected run with color-coded pills.
  - **Trends** - Chart.js line chart of OK / WARN / FAIL counts
    over the last 20 runs.
  - **Recurring** - top 25 WARN/FAIL verdicts ranked by frequency
    across the full loaded history.
- Tailwind CSS (via CDN), Alpine.js for reactivity, Chart.js for
  the trend visualization. No npm, no compilation step. View source
  to audit before opening.
- Complements the WPF desktop: desktop *runs* diagnostics, web
  *visualizes* them.

### repo

- Top-level README updated to list four sibling projects (was three).
- README gains a "When to use which" quick-reference table covering
  run / view / compare / bootstrap / help-non-technical scenarios.
- Quick-links section now includes `web/README.md`.

## [1.0.0] - 2026-06-01

First stable release. The repository now hosts three sibling projects.

### desktop/

First public release of the WPF / .NET 8 GUI front-end.
Distributable as a self-contained single-file `.exe` (~75 MB, no
.NET install required). Includes every roadmap item originally
queued for v2:

- Sidebar nav (Run, Diff, Trends, Plugins, Settings).
- **Run** tab: toolbar with `-Sanitize`, `-IncludeMiniDumps`,
  `-CaptureNetSeconds`; history sidebar with OK/WARN/FAIL count
  pills; embedded WebView2 viewer for `00-summary.html`.
- **Diff** tab: pick any two recorded runs; invokes
  `diff-diagnostics.ps1` and shows the result inline.
- **Trends** tab: ScottPlot line chart of OK/WARN/FAIL counts over
  the last 20 runs; top 15 recurring WARN/FAIL verdicts across all
  history.
- **Plugins** tab: enumerates `diagnostics/plugins/`; import,
  enable/disable (renames `.ps1 <-> .ps1.disabled`), delete, open
  folder, reload.
- **Settings** tab: weekly scheduled run via `schtasks.exe`; update
  check against the GitHub releases API; background update probe
  on startup.
- Optional code-signing during `build.bat` via `SIGNING_PFX` env
  var (kills the SmartScreen "Windows protected your PC" dialog
  on family machines).

### diagnostics/

First public release of the generic Windows diagnostic toolset.

**Core**
- `system-diagnostics.ps1` — single-command Windows collector with 10
  sections covering system info, Python state, project files + git,
  installed updates, event logs (incl. bug-checks and app crashes),
  reliability records, WER + LiveKernelReports + minidumps + MEMORY.DMP,
  drivers + storage + SMART + memory + battery, processes + services +
  startup + scheduled tasks + HID devices, network (adapters, TCP,
  DNS, WiFi, proxy, time skew, firewall, HTTP probes), DISM CheckHealth
  (admin), and `systeminfo`.
- Polished `00-summary.html` report: stats cards, color-coded verdict
  pills, sticky table-of-contents nav, two-column file index, footer,
  embedded CSS (no JS, no CDN).
- Hybrid library/standalone mode — dot-source for composition,
  invoke directly for a normal run.

**Likely fixes**
- `Get-LikelyFixes` matches summary verdicts against a rule table and
  emits plain-English remediation steps for common patterns: BSODs,
  app crashes, unhealthy disk, clock skew, missing Python, WindowsApps
  stub, WinINET proxy, DNS failures, DB cloud placeholder, DB integrity,
  DISM corruption, missing elevation.

**Trend tracking**
- Every run is recorded in `%USERPROFILE%\diagnostics-history.json`
  (last 100 entries). Each report's Trends section surfaces what's
  new vs. the previous run, what's been resolved, what's recurring
  in >=3 of the last 5 runs, and OK/WARN/FAIL counts over the last
  10 runs.
- `trends-diagnostics.ps1` — standalone history viewer with filtering
  by project and host.

**Other tools**
- `diff-diagnostics.ps1` — compare two report folders or zips and
  show what changed (verdicts, hotfixes, drivers, services, startup,
  event-log counts).
- `run-diagnostics.bat` — double-click launcher for non-technical
  users that downloads the latest collector, runs it, and offers to
  pre-fill an email via mailto:.
- `install.ps1` — copies system/diff/trends diagnostics to a folder
  on PATH (default `~\bin\`).

**Options and switches**
- `-Sanitize` — redact username, host name, USERPROFILE path, MAC
  addresses, and private IPs from every text file before zipping.
- `-IncludeMiniDumps` — bundle `C:\Windows\Minidump\*.dmp` (listing
  only without the flag).
- `-CaptureNetSeconds N` — `netsh trace` window for N seconds; bundles
  the `.etl`. Requires elevation.
- Crash-dump auto-analysis — if Windows Debugging Tools (`cdb.exe`)
  is installed, runs `!analyze -v` on recent minidumps and dumps the
  bug-check root cause as text.

**Plugins**
- New `plugins/` folder dot-sourced by `Invoke-SystemDiagnostics`
  after section 10. Each `.ps1` runs in-context and can call
  `Add-Summary`, `Save-Text`, `Write-Section`, etc. Disabled
  plugins (`.ps1.disabled`) are skipped.
- README + sample plugin shipped alongside.

**Encoding hardening**
- All `.ps1` files: UTF-8 BOM + CRLF, ASCII-only content. Sidesteps a
  PowerShell 5.1 parser bug where em-dashes in BOM-less files decode
  as stray quote characters under Windows-1252.
- `.gitattributes` marks `*.ps1` / `*.bat` / `*.cmd` as `binary` so
  the BOM + CRLF survive `git checkout` and raw GitHub downloads.

### media-inventory/

Media Inventory Scanner reaches feature parity with first stable.

**App**
- Tkinter desktop UI for cataloging CDs, books, and Blu-ray discs via
  USB barcode scanner (HID keyboard emulation).
- Four free lookup APIs: UPCItemDB, Google Books, Open Library,
  MusicBrainz. Results cached locally to avoid rate limits.
- SQLite storage with optional cover-art thumbnails (Pillow).
- Search, filter by category, CSV export, DB backup, View Log button.

**Configurable DB path**
- Resolved in order: `MEDIA_INVENTORY_DB` env var ->
  `~/.media_inventory_config.json` -> default `~/media_inventory.db`.
- `setup.ps1 -UseOneDrive` auto-detects `$env:OneDrive` and writes the
  config to point the DB at OneDrive for cross-device sync.
- `setup.ps1 -DbPath` for an arbitrary location (Dropbox, USB, etc.).
- Existing DB at default location is migrated automatically when a
  new path is configured.

**Logging**
- `applog.py` wires Python `logging` to a rotating file handler at
  `<db_dir>/media_inventory.log` (2 MB x 5 rotations). Lives next to
  the DB so cloud sync covers it too.
- INFO by default, DEBUG when `MEDIA_INVENTORY_DEBUG=1` or when
  `run.bat --debug` is used.
- Activity log calls in `database.py` (adds/updates/deletes), `lookup.py`
  (per-API attempts with timings, cache hits, exceptions), and `main.py`
  (app start, scans, backups, exports).
- Tk callback exceptions and `sys.excepthook` route to the same log.

**App diagnostics**
- `app-diagnostics.ps1` — Media-Inventory-specific wrapper that
  dot-sources `../diagnostics/system-diagnostics.ps1`, adds three
  sections (DB resolution + integrity + row counts, app log capture
  with rotated backups, end-to-end lookup pipeline test against a
  known-good UPC), and forwards `-Sanitize`, `-IncludeMiniDumps`,
  and `-CaptureNetSeconds` to the system collector.

**Bootstrap**
- `setup.ps1` installs Python and Git via winget (with direct
  python.org / git-scm.com installers as fallback), clones the repo,
  installs `requirements.txt`, optionally restores a DB backup, and
  configures the DB location.

### Repository

- Split into `diagnostics/` and `media-inventory/` subfolders.
- Top-level `README.md` is a one-page repo overview.
- `LICENSE` (MIT) and this `CHANGELOG.md` added at the root.
- `DIAGNOSTICS.md` (diagnostic-tool landing page) and
  `INSTRUCTIONS-FOR-USERS.md` (non-technical user guide) live under
  `diagnostics/`.

[1.0.0]: https://github.com/paulhale70/System-tools/releases/tag/v1.0.0
