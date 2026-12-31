# JobScout plan

JobScout is a local Electron app for searching, tracking and scoring job listings.
It lives in `jobscout/` because this repository already holds System-tools; the two share nothing.

Each milestone ends with `npm run lint`, `npm run typecheck` and `npm test` passing, then a commit.

| #   | Milestone            | Done when                                                                                                            |
| --- | -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | Scaffold and scoring | electron-vite, TypeScript, ESLint, Prettier and Vitest run. The scorer matches two hand-calculated fixture jobs      |
| 2   | Database             | Versioned migrations, repositories, cross-source deduplication, sample data                                          |
| 3   | Sources              | `JobSource` interface; Adzuna, USAJobs and manual import; retries, rate limits and clear errors, tested without keys |
| 4   | Main process         | Validated IPC, narrow preload, keychain secrets, scheduler, notifications, export, import and backup                 |
| 5   | Interface            | Search, Tracker, Dashboard, Resumes, Settings; shortcuts; light and dark; AA contrast                                |
| 6   | End-to-end tests     | Search, save, move, note and CSV export in the real app, plus a live search against a local stand-in for Adzuna      |
| 7   | Packaging and docs   | Installers, README, architecture, adding a source, scoring                                                           |

## Look

The interface follows the Family History desktop app: the same paper-white and night-green surfaces, teal and
rust accents, Newsreader titles with Inter text, a header with a status strip and underlined tabs, and quiet
bordered cards. Fonts are bundled so the app looks the same offline.

## Decisions

- **better-sqlite3 13** ships N-API binaries for every platform, so there is no rebuild step and unit tests run in plain Node.
- **`safeStorage`, not `keytar`.** keytar is archived and needs its own native build.
- **`.env` is a way in, not the store.** Keys found there are read in memory; Settings can move them to the OS keychain.
- **Extra tables.** `job_status` holds only the current status, so weekly charts and the funnel need `status_events`.
  `job_sources` records every source of a merged job, `search_runs` the search activity, `settings` the preferences.
- **No scraping.** Indeed, Dice, ZipRecruiter and LinkedIn are manual import only.
