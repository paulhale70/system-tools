import type { Database } from 'better-sqlite3';

/**
 * Applied in order, once each; `PRAGMA user_version` records how many have run.
 * Never edit or reorder a released entry. To change the schema, add one to the end.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE jobs (
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL,
    source_job_id TEXT NOT NULL,
    dedupe_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    company TEXT NOT NULL,
    location TEXT NOT NULL,
    remote_type TEXT NOT NULL,
    salary_min INTEGER,
    salary_max INTEGER,
    currency TEXT,
    posted_at TEXT,
    url TEXT,
    description TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );
  CREATE TABLE job_sources (
    source TEXT NOT NULL,
    source_job_id TEXT NOT NULL,
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    url TEXT,
    PRIMARY KEY (source, source_job_id)
  );
  CREATE INDEX job_sources_job ON job_sources(job_id);
  CREATE TABLE job_status (
    job_id INTEGER PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    next_action_date TEXT
  );
  CREATE INDEX job_status_status ON job_status(status);
  CREATE TABLE status_events (
    id INTEGER PRIMARY KEY,
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    at TEXT NOT NULL
  );
  CREATE INDEX status_events_job ON status_events(job_id);
  CREATE TABLE notes (
    id INTEGER PRIMARY KEY,
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX notes_job ON notes(job_id);
  CREATE TABLE searches (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    query TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_run_at TEXT
  );
  CREATE TABLE search_runs (
    id INTEGER PRIMARY KEY,
    search_id INTEGER REFERENCES searches(id) ON DELETE SET NULL,
    source TEXT NOT NULL,
    at TEXT NOT NULL,
    found INTEGER NOT NULL,
    added INTEGER NOT NULL,
    error TEXT
  );
  CREATE TABLE resumes (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX one_default_resume ON resumes(is_default) WHERE is_default = 1;
  CREATE TABLE scores (
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    resume_id INTEGER NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
    score INTEGER NOT NULL,
    matched_terms TEXT NOT NULL,
    missing_terms TEXT NOT NULL,
    computed_at TEXT NOT NULL,
    PRIMARY KEY (job_id, resume_id)
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  `
  ALTER TABLE searches ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE daily_runs (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL,
    started_by TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    status TEXT NOT NULL,
    searches INTEGER NOT NULL DEFAULT 0,
    found INTEGER NOT NULL DEFAULT 0,
    added INTEGER NOT NULL DEFAULT 0,
    duplicates INTEGER NOT NULL DEFAULT 0,
    added_ids TEXT NOT NULL DEFAULT '[]',
    problems TEXT NOT NULL DEFAULT '[]',
    file TEXT
  );
  CREATE INDEX daily_runs_date ON daily_runs(date);
  `,
];

export function migrate(db: Database, migrations: readonly string[] = MIGRATIONS): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current > migrations.length)
    throw new Error('This data was saved by a newer version of JobScout. Update the app to open it.');
  for (let i = current; i < migrations.length; i++) {
    db.transaction(() => {
      db.exec(migrations[i] as string);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}
