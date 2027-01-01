# pahate-overwatch

The interactive desktop app, built the same way as the Family History app:
one page (`index.html`), published as a private Claude artifact and installed
from the Claude desktop app with **Install as app**. No build step, no .NET.

It was called "System Tools" at first. Its data folder keeps that name, so earlier runs and settings still work.

The pages sit under six sections: Home, Health, Fix, Network, Reports and Settings.

| Page | What it does |
| --- | --- |
| **Home** | One overall status with the most useful next step. Run diagnostics with live progress and output, what needs attention (new / seen before / cleared) with the fix, live processor, memory and disk use, Windows tools |
| **Reports** | Every run, its findings, and each collected file readable in the app (CSV files as filterable tables) |
| **Findings** | Every finding across all runs, with a chart by run |
| **Solver** | Crashes and failed updates from the last 90 days, grouped by program and error code, with the usual reason and what to try first. Notes the fixes you try, and two weeks later says whether they helped |
| **Timeline** | App crashes, blue screens, Windows updates, drivers and installs over 90 days, with a clue when crashes began right after a change |
| **Hardware** | Drive wear and temperature, battery capacity and memory. Also estimates when a drive will be full or a drive or battery worn out, from the daily readings and past runs. One reading a day is kept in `%LOCALAPPDATA%\SystemTools\hardware-history.json` |
| **Fixes** | Repair Windows files, reset the network, sync the clock, clear temporary files and more. Shows the commands and waits for an OK |
| **Storage** | Largest folders and files on a drive, with drill-down and Recycle Bin. Windows, programs, app data and the standard folders are locked. Windows' own folder can read high, because it stores some files under two names. **What's growing** keeps one look a week at the Windows drive, while the app is open, and shows which folders grew |
| **Startup** | Programs that start with Windows, on or off. Uses the same records as Task Manager. Scheduled tasks and services are not listed. **How long Windows takes to start** reads Windows' own startup log (administrator), shows whether starts got slower and what changed just before |
| **Security** | Antivirus, firewall, encryption, Windows updates, administrator accounts and permission prompts. What Windows doesn't report is shown as unknown, not as a problem |
| **Backups** | File History, OneDrive folder backup and a few well-known backup programs, plus a button for backups you make yourself |
| **App updates** | Newer versions of installed programs, through winget. Shows the commands and waits for an OK |
| **Drivers** | Saves a copy of the drivers from PC and device makers, and can go back to a saved one. The driver in use is saved first, and nothing is deleted from Windows' driver store. Storage and system drivers can be saved but not changed here. Copies are in `%LOCALAPPDATA%\SystemTools\drivers` |
| **Slow PC** | Records the processor, memory and busiest drive for 1 to 10 minutes and names what was the limit. Doesn't measure the graphics card. **When the PC was busy** notes each time the processor stays busy for 3 minutes or more, and which programs caused it |
| **Who's home** | Devices on your home network, whose they are, and who is home or away. Asks before the first check, and only checks networks you confirmed. **Identify devices** asks them what they are, over mDNS and UPnP. Kept in `%LOCALAPPDATA%\SystemTools\network.json` |
| **Wi-Fi** | Signal, channels and how crowded they are, your access points, and nearby and saved networks |
| **Adapter test** | Tests each connected Wi-Fi adapter in turn, in one place: signal, lost pings, and a 25 MB download from Cloudflare that can be switched off. Says which adapter was better in each place |
| **Bluetooth** | Paired devices, and nearby low energy gadgets on request |
| **Connection health** | Pings the router and 1.1.1.1 each second while open, says which side a problem is on, and lists events |
| **Wi-Fi survey** | Ten readings per room, advice, floor plans with a heat map, and an HTML report |
| **Capture** | Snapshots, CSV recording, and packet capture with pktmon, explained in plain words |
| **Apps online** | How much each program sends and receives, live. Uses Windows' own network events (`Microsoft-Windows-Kernel-Network`), so it needs administrator rights. Amounts only, never contents |
| **Outage log** | Off until switched on. Records internet drops and slow spells while the app is open and where the fault was, with a report for the provider. Kept in `%LOCALAPPDATA%\SystemTools\outages.json` |
| **Internet check** | Checks Wi-Fi, router, provider, website lookup and web pages in order, and says where it breaks |
| **Changes** | What the app changed, kept in `%LOCALAPPDATA%\SystemTools\changes.json`. Startup switches and deleted items can be undone. The two bigger fixes offer a restore point first |
| **This week** | Weekly summary: problems, crashes, internet drops, new devices, drives, backups and changes. Can be saved as a page |
| **Compare** | New and cleared problems, plus driver, update, service and startup changes |
| **Crash dumps** | Lists crash files, explains one, keeps earlier explanations |
| **Bug report** | Your description plus system details, findings, a crash explanation and chosen files, with personal details hidden. Copy it, save a zip, or open a prefilled GitHub issue. Dump files are never included |
| **Plugins** | Add, view, switch on or off, delete |
| **Settings** | App name, color and sections, administrator features on or off, weekly run, alerts, extra crash file and symbol folders |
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
its owner). Ask Claude to "publish the pahate-overwatch app". The artifact's files are:

| Served as | Source |
| --- | --- |
| `index.html` | `app/index.html` |
| `engine/system-diagnostics.txt` | `diagnostics/system-diagnostics.ps1` |
| `engine/analyze-dump.txt` | `diagnostics/analyze-dump.ps1` |
| `engine/diff-diagnostics.txt` | `diagnostics/diff-diagnostics.ps1` |
| `engine/trends-diagnostics.txt` | `diagnostics/trends-diagnostics.ps1` |
| `engine/sample-plugin.txt` | `diagnostics/plugins/_sample.ps1.disabled` |
| `engine/oui.txt` | `app/data/oui.tsv` (device makers, from Wireshark's `manuf` list by way of homenet) |

Declared capabilities: `{"desktop": {}, "sample": {}}`. Republish after changing a script in
`diagnostics/`, or the app keeps installing the old one.

## Other things it does

- **Tray icon and alerts** (Settings): tells you when a drive is nearly full, a weekly run finds something new, or a drive or battery looks worn. Only while the app is open.
- **Explain this report**: sends the findings, with personal details hidden, to Claude on your own account, only when pressed. Needs the artifact's `sample` capability beside `desktop`.
- **Reports from other PCs** (Reports): opens a report zip someone sends you. Only plain report files at its top level are unpacked, into `%LOCALAPPDATA%\SystemTools\shared`, and no button there acts on this PC.

## Network section and homenet

These pages are a port of the [homenet](https://github.com/paulhale70/homenet) project, so Python isn't needed.
If homenet is on the PC, its device names and history are read from
`%USERPROFILE%\.homenet` and never changed. If its scheduled check stays on,
both can send alerts.

Not carried over: the web page other devices can open, measuring with an
Android phone, raw Bluetooth advert recording, online maker lookups and the
tshark cross-check. Use homenet for those. Wi-Fi details are read from `netsh`,
so they need Windows in English, and Windows 11 only lists networks when
Location is on for desktop apps.

## Public edition

`node app/build-public.mjs <output folder>` makes **Rigkeeper**, the same app
for other people, from the same source. It differs in four ways:

- The first start asks which sections to show, a name and a color.
- Network scanning and administrator features are off until switched on.
- It keeps its files in `%LOCALAPPDATA%\Rigkeeper`, so both can be installed.
- No GitHub repository is filled in on the Bug report page.

Both editions read the same run history (`diagnostics-history.json` in the
user's folder). Publish the output folder as its own artifact, and build it
again after every change to the app or to `diagnostics/`.
