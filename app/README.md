# System Tools app

The interactive desktop app, built the same way as the Family History app:
one page (`index.html`), published as a private Claude artifact and installed
from the Claude desktop app with **Install as app**. No build step, no .NET.

The pages sit under five sections: Home, Health, Fix, Reports and Settings.

| Page | What it does |
| --- | --- |
| **Home** | One overall status with the most useful next step. Run diagnostics with live progress and output, what needs attention (new / seen before / cleared) with the fix, live processor, memory and disk use, Windows tools |
| **Reports** | Every run, its findings, and each collected file readable in the app (CSV files as filterable tables) |
| **Findings** | Every finding across all runs, with a chart by run |
| **Timeline** | App crashes, blue screens, Windows updates, drivers and installs over 90 days, with a clue when crashes began right after a change |
| **Hardware** | Drive wear and temperature, battery capacity and memory. One reading a day is kept in `%LOCALAPPDATA%\SystemTools\hardware-history.json` |
| **Fixes** | Repair Windows files, reset the network, sync the clock, clear temporary files and more. Shows the commands and waits for an OK |
| **Storage** | Largest folders and files on a drive, with drill-down and Recycle Bin. Windows, programs, app data and the standard folders are locked. Windows' own folder can read high, because it stores some files under two names |
| **Startup** | Programs that start with Windows, on or off. Uses the same records as Task Manager. Scheduled tasks and services are not listed |
| **Security** | Antivirus, firewall, encryption, Windows updates, administrator accounts and permission prompts. What Windows doesn't report is shown as unknown, not as a problem |
| **Backups** | File History, OneDrive folder backup and a few well-known backup programs, plus a button for backups you make yourself |
| **App updates** | Newer versions of installed programs, through winget. Shows the commands and waits for an OK |
| **Slow PC** | Records the processor, memory and busiest drive for 1 to 10 minutes and names what was the limit. Doesn't measure the graphics card |
| **Internet** | Checks Wi-Fi, router, provider, website lookup and web pages in order, and says where it breaks |
| **Changes** | What the app changed, kept in `%LOCALAPPDATA%\SystemTools\changes.json`. Startup switches and deleted items can be undone. The two bigger fixes offer a restore point first |
| **Compare** | New and cleared problems, plus driver, update, service and startup changes |
| **Crash dumps** | Lists crash files, explains one, keeps earlier explanations |
| **Bug report** | Your description plus system details, findings, a crash explanation and chosen files, with personal details hidden. Copy it, save a zip, or open a prefilled GitHub issue. Dump files are never included |
| **Plugins** | Add, view, switch on or off, delete |
| **Settings** | Weekly run, alerts, extra crash file and symbol folders |
| **Self-test** | Tries each part of the app on this PC and gives a pass/fail list to copy, with personal details hidden |

Ctrl+K searches findings, runs, crash files and Windows tools.

## How it works

- The page uses the artifact `desktop` capability (files, processes) and
  needs **full access**, asked for on first start and after each new version.
- The PowerShell engine is not duplicated here. The scripts in `diagnostics/`
  are published beside the page as `engine/*.txt`; at start the app copies
  them to `%LOCALAPPDATA%\SystemTools\diagnostics`, the folder the `.exe`
  uses too. A newer engine already there is left alone.
- It shares the run history, settings, plugins and weekly task with the `.exe`.
- The plain-English fixes are read from `Get-LikelyFixes` in
  `system-diagnostics.ps1`. Keep each rule on one line in the
  `@{ Pattern = '...' ; Fix = '...' }` form.

## Publishing a change

The artifact is https://claude.ai/artifact/KY9JuMbqtmzYvpZhGvyrpJ (private to
its owner). Ask Claude to "publish the System Tools app". The artifact's files are:

| Served as | Source |
| --- | --- |
| `index.html` | `app/index.html` |
| `engine/system-diagnostics.txt` | `diagnostics/system-diagnostics.ps1` |
| `engine/analyze-dump.txt` | `diagnostics/analyze-dump.ps1` |
| `engine/diff-diagnostics.txt` | `diagnostics/diff-diagnostics.ps1` |
| `engine/trends-diagnostics.txt` | `diagnostics/trends-diagnostics.ps1` |
| `engine/sample-plugin.txt` | `diagnostics/plugins/_sample.ps1.disabled` |

Declared capability: `{"desktop": {}}`. Republish after changing a script in
`diagnostics/`, or the app keeps installing the old one.

## Other things it does

- **Tray icon and alerts** (Settings): tells you when a drive is nearly full, a weekly run finds something new, or a drive or battery looks worn. Only while the app is open.
- **Explain this report**: sends the findings, with personal details hidden, to Claude on your own account, only when pressed. Needs the artifact's `sample` capability beside `desktop`.
- **Reports from other PCs** (Reports): opens a report zip someone sends you. Only plain report files at its top level are unpacked, into `%LOCALAPPDATA%\SystemTools\shared`, and no button there acts on this PC.
