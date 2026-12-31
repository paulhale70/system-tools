# JobScout

A desktop app for searching, tracking and scoring job listings. Everything is stored on your computer, and everything
except the live searches works offline. It looks like the Family History app.

- **Search** by keyword, place, workplace, date and salary, and rank results against your resume
- **Tracker** board from New to Offer, with notes and next-action dates
- **Dashboard** of your search activity and pipeline
- **Daily run** of your saved searches, with the new listings in a CSV file, even when the app is closed
- **Scores you can check**: every listing shows which terms matched and the sum behind the number

## Open it on Windows

Install [Node.js](https://nodejs.org) 22.12 or later, then double-click **`JobScout.cmd`**. The first time, it installs
and builds the app, which takes a few minutes. After that it opens the app in a few seconds, and rebuilds by itself when
the code has changed.

For an icon on your desktop, double-click **`Create desktop shortcut.cmd`** once.

On other systems, `npm run launch` does the same. The launcher uses your real data, shared with the installed app and
separate from the sample data in development. If the app does not open, look in `out/launch.log`.

## Set up for development

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
cd jobscout
npm install
```

```bash
npm run dev
```

The first run in development loads sample listings and a sample resume, so you can try everything without an API key.
The launcher and the installed app start empty; **Settings > Load sample data** adds the same listings, and **Remove sample data** takes
them out again.

## Add API keys

| Source | Get a key | What it needs |
| --- | --- | --- |
| Adzuna | [developer.adzuna.com](https://developer.adzuna.com) | App ID and app key |
| USAJobs | [developer.usajobs.gov](https://developer.usajobs.gov) | API key and the email you requested it with |

Enter them in **Settings > API keys**. They are encrypted by your operating system's keychain and never shown again.

Or copy `.env.example` to `.env` and fill it in. Git ignores that file. Because `.env` is plain text, Settings offers to
copy its keys to the keychain, after which you can delete it. The installed app looks for `.env` in its data folder.

For Indeed, Dice, ZipRecruiter, LinkedIn and other sites with no public API, use **Search > Add listings by hand** to
paste a listing or load a CSV file. JobScout does not read those sites itself, because their terms do not allow it.
`fixtures/manual-import.csv` is an example file.

## Daily run

Every day at 07:00, JobScout runs your saved searches and writes the new listings to
`JobScout/exports/jobscout-daily-YYYY-MM-DD.csv` in your home folder. **Settings > Daily run** changes the time and the
folder, and the **Dashboard** shows how the last run went and has a **Run now** button. To run it now without the window:

```bash
npm run daily
```

[Daily run](docs/DAILY_RUN.md) explains how to schedule that command, so the run happens with the app closed.

## Keyboard

`/` keywords · `j` `k` next and previous result · `s` save · `a` mark applied · `n` add a note. Settings can turn these off.

## Tests

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run lint
```

The end-to-end tests open real app windows. On a Linux server with no screen, put `xvfb-run -a` in front.

## Build installers

On Windows, for an `.exe` installer:

```bash
npm run dist:win
```

On a Mac, for a `.dmg` for each of Apple and Intel processors:

```bash
npm run dist:mac
```

The result is in `dist/`. Build each on its own system: a `.dmg` can only be made on a Mac. The installers are **not
signed**, so Windows SmartScreen and macOS Gatekeeper warn the first time. Signing needs a paid certificate; see the
[electron-builder guide](https://www.electron.build/code-signing).

## Your data

The database is `jobscout.db` in `%APPDATA%\JobScout` (Windows) or `~/Library/Application Support/JobScout` (macOS).

- **Export CSV or JSON** writes the listings you track, with notes. JSON can be imported again.
- **Back up to a file** copies the whole database, resumes included, without API keys. To restore one, quit JobScout and
  replace `jobscout.db` with your copy.

Your resume is only ever read by the scoring code on your computer.

## Known limitations

- Adzuna sends about the first 500 characters of a description, so its scores rest on partial text. Pasting the full
  listing by hand merges with it and scores it again.
- Adzuna's own salary estimates are left out, so many of its listings say "Not stated".
- Adzuna has no remote filter. JobScout searches for the word "remote" and keeps listings that clearly say so.
- Each keyword and place is a separate request: the default profile uses 10 per source. Adzuna's free plan allows 250 a
  day, so keep automatic runs a few hours apart.
- A source returns its first page only: 50 listings per request from Adzuna, 100 from USAJobs.
- "Metro area" knows the towns around Seattle. For other cities it matches the city name in stored listings, though
  online searches still cover the area around it.
- Automatic searches run only while the app is open, apart from the [daily run](docs/DAILY_RUN.md) if you schedule it.
- On Linux, saving keys needs a desktop keyring. Without one, use `.env`.

## More

[Plan](docs/PLAN.md) · [Architecture](docs/ARCHITECTURE.md) · [Adding a source](docs/ADDING_A_SOURCE.md) ·
[Scoring](docs/SCORING.md) ·
[Daily run](docs/DAILY_RUN.md)
