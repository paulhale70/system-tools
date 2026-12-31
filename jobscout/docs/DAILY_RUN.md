# Daily run

Once a day, JobScout runs every saved search that has **Include in the daily run** ticked (**Search > Saved searches**; new
searches start ticked). It stores and scores what is new, and writes those listings to a CSV file.

There are two ways to run it. You can use both: a day that already has a successful run is not run again.

| | When it runs | Set up |
| --- | --- | --- |
| **App open** | At the time in **Settings > Daily run**, 07:00 at first. If the app was closed then, when you open it. | Save a search and add an API key |
| **App closed** | When your operating system starts the `daily` command | [Windows](#windows), [macOS](#macos) or [Linux](#linux), below |

The time in Settings is only for the app. Your operating system keeps its own time for the command, so change both.

## The command

From the `jobscout` folder. Like the launcher, it installs and builds first if the code has changed:

```bash
npm run daily
```

The installed app does the same when started with the word `daily`:

| System | Command |
| --- | --- |
| Windows | `"%LOCALAPPDATA%\Programs\JobScout\JobScout.exe" daily`, or the folder you chose when installing |
| macOS | `/Applications/JobScout.app/Contents/MacOS/JobScout daily` |
| Linux | `/path/to/JobScout-1.0.0-linux-x86_64.AppImage daily` |

- **It opens no window.** It prints a summary, then leaves with exit code 0, or 1 if the run failed. The installed Windows
  app cannot print to a terminal, so look at the Dashboard instead.
- **If the app is open**, the command passes the run to it and leaves at once with 0. The Dashboard shows the result.
- **If today's run is already done**, it says so and does nothing. To run again anyway, add `--force`
  (`npm run daily -- --force`).

## The file

`jobscout-daily-YYYY-MM-DD.csv`, dated in your own time zone, in `JobScout/exports` in your home folder unless you choose
another folder in Settings. One row for each new listing, best score first:

`score, title, company, location, remote_type, salary_min, salary_max, currency, posted_at, source, url, matched_terms, missing_terms, first_seen_at`

- **"New" means not stored in JobScout before.** Listings you already found by searching, or by **Also run saved searches
  every few hours**, are not in the file.
- With nothing new, the file has just the header row.
- Running again on the same day rewrites that day's file with the new listings of every run that day. **Changes you made
  to the file are lost**, so save your own copy under another name.
- `score` and the two term columns use your default resume. Without one they are empty.
- Times are in UTC. Terms, and sources when there are several, are separated by `; `.
- The file is UTF-8 with a byte order mark, quoted as in RFC 4180. Text that starts with `=`, `+`, `-` or `@` gets a `'` in
  front, because Excel would otherwise run it as a formula.

## The log

The **Dashboard** shows the last run, and **Recent daily runs** the ones before it: start and end, listings found, new and
duplicate, and any problem. Found can be more than new and duplicate together, because listings with your exclude terms
are left out.

| Result | Meaning |
| --- | --- |
| Succeeded | Every source with an API key answered |
| A source failed | The file has the results of the others. The log names the one that failed |
| Failed | No source answered, or the file could not be written. The app tries again an hour later if it is open |

A common reason for a file that cannot be written is that it is open in Excel. Close it and choose **Run now**: the
listings are not lost, and go into the file then.

## Windows

Run these in PowerShell. You do not need to run it as administrator. The task runs while you are signed in, which it needs
to read your saved API keys, and `StartWhenAvailable` makes up a run missed while the computer was off or asleep.

**If you use `JobScout.cmd`**, go to the `jobscout` folder first. A black window shows while it works.

```powershell
$action = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument 'scripts\launch.mjs daily' -WorkingDirectory (Get-Location).Path
$trigger = New-ScheduledTaskTrigger -Daily -At '07:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'JobScout daily run' -Action $action -Trigger $trigger -Settings $settings -Force
```

**If you installed JobScout** with its installer, in the usual folder:

```powershell
$action = New-ScheduledTaskAction -Execute "$env:LOCALAPPDATA\Programs\JobScout\JobScout.exe" -Argument 'daily'
$trigger = New-ScheduledTaskTrigger -Daily -At '07:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'JobScout daily run' -Action $action -Trigger $trigger -Settings $settings -Force
```

Try it:

```powershell
Start-ScheduledTask -TaskName 'JobScout daily run'
```

A minute or two later, `LastTaskResult` should be 0 (267009 means it is still running):

```powershell
Get-ScheduledTaskInfo -TaskName 'JobScout daily run'
```

To change the time, run the first block again with another time. To remove the task:

```powershell
Unregister-ScheduledTask -TaskName 'JobScout daily run' -Confirm:$false
```

## macOS

Save this as `~/Library/LaunchAgents/com.paulhale.jobscout.daily.plist`. launchd makes up a run missed while the Mac was
asleep, but not one missed while it was off.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.paulhale.jobscout.daily</string>
  <key>ProgramArguments</key>
  <array>
    <string>/Applications/JobScout.app/Contents/MacOS/JobScout</string>
    <string>daily</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>7</integer>
    <key>Minute</key>
    <integer>0</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>/tmp/jobscout-daily.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/jobscout-daily.log</string>
</dict>
</plist>
```

To run from the code instead, replace the two `ProgramArguments` strings with the full path of `node` (`which node`), the
full path of `scripts/launch.mjs`, and `daily`.

Turn it on:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.paulhale.jobscout.daily.plist
```

Try it. The first time, macOS may ask whether JobScout can use its keychain entry; choose **Always Allow**:

```bash
launchctl kickstart gui/$(id -u)/com.paulhale.jobscout.daily
```

Turn it off, which you also need to do before turning on an edited file:

```bash
launchctl bootout gui/$(id -u)/com.paulhale.jobscout.daily
```

## Linux

Open your cron table:

```bash
crontab -e
```

Add this line, with your own paths (`which node` prints the first one). cron does not make up missed runs.

```cron
0 7 * * * /usr/bin/node /home/you/system-tools/jobscout/scripts/launch.mjs daily >> /tmp/jobscout-daily.log 2>&1
```

cron has no screen, which the script allows for. For the AppImage, say so yourself:

```cron
0 7 * * * /home/you/JobScout.AppImage --ozone-platform=headless --disable-gpu daily >> /tmp/jobscout-daily.log 2>&1
```

- cron usually cannot reach the desktop keyring, so keys saved in Settings are missing there. Put them in a `.env` file in
  `~/.config/JobScout`, or start the line's command with
  `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus`.
- Notifications need that same address.
- The log can contain messages from Chromium about D-Bus or displays. They do no harm.
- If you open JobScout during a run started this way, no window appears until you open it again after the run.

## Limits

- Each keyword and place in a search is one request per source, and Adzuna's free plan allows 250 a day. A search with 5
  keywords and 2 places uses 10. JobScout spaces its requests out, so several large searches take a few minutes.
- Notifications work as for other searches: one when new listings reach the score set in Settings. Clicking one after the
  command has finished does not open the listing.
