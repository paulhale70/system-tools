# System Tools app

The interactive desktop app, built the same way as the Family History app:
one page (`index.html`), published as a private Claude artifact and installed
from the Claude desktop app with **Install as app**. No build step, no .NET.

| Tab | What it does |
| --- | --- |
| **Home** | Run diagnostics with live progress and output, what needs attention (new / seen before / cleared) with the fix, live processor, memory and disk use, Windows tools |
| **Reports** | Every run, its findings, and each collected file readable in the app (CSV files as filterable tables) |
| **Findings** | Every finding across all runs, with a chart by run |
| **Fixes** | Repair Windows files, reset the network, sync the clock, clear temporary files and more. Shows the commands and waits for an OK |
| **Storage** | Largest folders and files on a drive, with drill-down and Recycle Bin. Windows, programs, app data and the standard folders are locked. Windows' own folder can read high, because it stores some files under two names |
| **Startup** | Programs that start with Windows, on or off. Uses the same records as Task Manager. Scheduled tasks and services are not listed |
| **Compare** | New and cleared problems, plus driver, update, service and startup changes |
| **Crash dumps** | Lists crash files, explains one, keeps earlier explanations |
| **Bug report** | Your description plus system details, findings, a crash explanation and chosen files, with personal details hidden. Copy it, save a zip, or open a prefilled GitHub issue. Dump files are never included |
| **Plugins** | Add, view, switch on or off, delete |
| **Settings** | Weekly run, extra crash file and symbol folders |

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
