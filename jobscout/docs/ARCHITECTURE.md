# Architecture

```
renderer (React, sandboxed)          preload                main process (Node)
  screens, components        ->  window.jobscout  ->  ipc/request.ts   validates with Zod
  store.ts (Zustand)             one function per     ipc/handlers.ts  one handler per request
                                 request                 |
                                                         +-- db/        SQLite repositories, migrations
                                                         +-- sources/   Adzuna, USAJobs, manual import
                                                         +-- scheduler, secrets, transfer
        src/shared: types, Zod schemas, places, text and scoring. No Node, no Electron.
```

## The two processes

- The page has no Node access: `contextIsolation` and `sandbox` are on, `nodeIntegration` is off.
- `src/shared/schemas.ts` lists every request with the schema for its input. TypeScript derives the page's API,
  the preload list and the handler table from it, so forgetting one of them is a compile error.
- `ipc/request.ts` rejects unknown requests and invalid input, and turns every exception into `{ ok: false, error }`.
  Requests are accepted only from the app window's own top frame.
- The built page's content policy blocks all network access. Only the main process goes online, and only to the job APIs.
- The page asks to open a listing by its id. The main process looks up the address and opens it only if it is http or https.

## Data

`jobscout.db` is in the data folder: `%APPDATA%\JobScout` on Windows, `~/Library/Application Support/JobScout` on macOS.
Development uses `JobScout-dev` instead, so sample listings never mix with a real search.

Tables beyond the original specification, and why:

| Table | Reason |
| --- | --- |
| `job_sources` | Every source of a merged listing |
| `status_events` | `job_status` keeps only the current status; weekly charts and the funnel need the history |
| `search_runs` | Search activity on the dashboard, with failures |
| `settings` | Profile, theme, automation. Never keys |

**Migrations.** `db/migrations.ts` is a list of SQL scripts; `PRAGMA user_version` counts how many have run. To change
the schema, add one to the end and never edit an old one. Each runs in a transaction, the file is copied to
`jobscout.db.v<N>.bak` first, and a file from a newer version is refused rather than damaged.

**Deduplication.** Two listings are the same when company, title and location match after normalizing: case,
punctuation, "Inc." and similar, counties, and state names. The first record is kept. A duplicate adds its source,
fills empty fields, and replaces the description only if its own is longer, because Adzuna sends just the beginning.

## Keys

`secrets.ts` encrypts keys with Electron `safeStorage` (Keychain, Windows DPAPI, or the Linux keyring) into
`keys.json`, separate from the database, so no export or backup can include one. A `.env` file is read as a fallback.
The page can set or remove a key and see whether it exists. No request returns one, and network errors are rewritten
so an address containing a key never reaches a message or log. On Linux without a keyring, saving is refused.

## Searching

Filters always run on stored listings, so everything but **Search online** works offline. A live search asks each
source for every keyword and place pair, stores the results, then shows them with the other filters applied. Listings
a source returned are not held to the keyword and place filters again: it matched them on text JobScout may not have.

Sources run side by side and fail separately. `sources/http.ts` limits requests per minute, times out after 20 seconds,
and retries network errors, 429 and 5xx answers up to three times with exponential backoff and jitter.

## Tests

- `tests/unit` runs in plain Node against in-memory databases, a fake clock and canned answers.
- `tests/e2e` drives the real app, each test with its own data folder. `live.spec.ts` points the Adzuna adapter at a
  local server through `JOBSCOUT_ADZUNA_URL`, which packaged builds ignore. `quality.spec.ts` runs axe's WCAG A and AA
  rules on every screen in both themes.
