import type { Database } from 'better-sqlite3';
import { dedupeKey, matchesPlace } from '@shared/places';
import type { ListJobs, SearchProfile, SearchQuery } from '@shared/schemas';
import { containsAllWords, containsPhrase, searchable } from '@shared/text';
import type { Job, JobDetail, JobPage, JobSummary, Note, SourceId, Status, StatusEvent } from '@shared/types';

export interface UpsertResult {
  id: number;
  added: boolean;
}

interface SummaryRow extends Omit<JobSummary, 'sources' | 'hasUrl'> {
  sources: string;
  url: string | null;
}
type SearchRow = SummaryRow & { description: string };

const SUMMARY = `
  SELECT j.id, j.title, j.company, j.location, j.remote_type AS remoteType, j.salary_min AS salaryMin,
    j.salary_max AS salaryMax, j.currency, j.posted_at AS postedAt, j.first_seen_at AS firstSeenAt, j.url,
    (SELECT group_concat(DISTINCT source) FROM job_sources WHERE job_id = j.id) AS sources,
    st.status, st.next_action_date AS nextActionDate, s.score,
    (SELECT count(*) FROM notes WHERE job_id = j.id) AS noteCount`;
const FROM = `
  FROM jobs j JOIN job_status st ON st.job_id = j.id
  LEFT JOIN scores s ON s.job_id = j.id AND s.resume_id = (SELECT id FROM resumes WHERE is_default = 1)`;

const MAX_ROWS = 500;
const DAY = 86_400_000;

const toSummary = (row: SummaryRow): JobSummary => ({
  id: row.id,
  title: row.title,
  company: row.company,
  location: row.location,
  remoteType: row.remoteType,
  salaryMin: row.salaryMin,
  salaryMax: row.salaryMax,
  currency: row.currency,
  postedAt: row.postedAt,
  firstSeenAt: row.firstSeenAt,
  hasUrl: row.url !== null,
  sources: (row.sources ?? '').split(',').filter(Boolean) as SourceId[],
  status: row.status,
  nextActionDate: row.nextActionDate,
  score: row.score,
  noteCount: row.noteCount,
});

/** Must-have and exclude terms from the profile. */
export function passesProfile(job: { title: string; description: string }, profile: SearchProfile): boolean {
  if (profile.mustHave.length + profile.exclude.length === 0) return true;
  const text = searchable(`${job.title} . ${job.description}`);
  return (
    profile.mustHave.every((t) => containsPhrase(text, t)) &&
    !profile.exclude.some((t) => containsPhrase(text, t))
  );
}

function matchesSalary(job: SummaryRow, q: SearchQuery): boolean {
  if (q.salaryMin === null && q.salaryMax === null) return true;
  const low = job.salaryMin ?? job.salaryMax;
  const high = job.salaryMax ?? job.salaryMin;
  if (low === null || high === null) return q.includeUnknownSalary;
  return (q.salaryMin === null || high >= q.salaryMin) && (q.salaryMax === null || low <= q.salaryMax);
}

function matchesKeywords(job: SearchRow, keywords: string[]): boolean {
  if (keywords.length === 0) return true;
  const title = searchable(job.title);
  if (keywords.some((k) => containsAllWords(title, k))) return true;
  const body = searchable(job.description);
  return keywords.some((k) => containsPhrase(body, k));
}

export class JobsRepo {
  constructor(private readonly db: Database) {}

  /**
   * Stores a listing, or merges it into the one it duplicates. The first record wins: a duplicate only adds its
   * source, fills fields that were empty, and replaces the description if it has a longer one, because some APIs
   * return only the start of it.
   */
  upsert(job: Job, now = new Date().toISOString()): UpsertResult {
    return this.db.transaction((): UpsertResult => {
      const key = dedupeKey(job);
      const existing = (this.db
        .prepare('SELECT job_id AS id FROM job_sources WHERE source = ? AND source_job_id = ?')
        .get(job.source, job.sourceJobId) ??
        this.db.prepare('SELECT id FROM jobs WHERE dedupe_key = ?').get(key)) as { id: number } | undefined;

      let id: number;
      if (existing) {
        id = existing.id;
        this.db
          .prepare(
            `UPDATE jobs SET last_seen_at = @now, url = coalesce(url, @url), posted_at = coalesce(posted_at, @postedAt),
             currency = CASE WHEN salary_min IS NULL AND salary_max IS NULL THEN @currency ELSE currency END,
             salary_min = CASE WHEN salary_min IS NULL AND salary_max IS NULL THEN @salaryMin ELSE salary_min END,
             salary_max = CASE WHEN salary_min IS NULL AND salary_max IS NULL THEN @salaryMax ELSE salary_max END,
             remote_type = CASE WHEN remote_type = 'unknown' THEN @remoteType ELSE remote_type END,
             description = CASE WHEN length(@description) > length(description) THEN @description ELSE description END
             WHERE id = @id`,
          )
          .run({ ...job, id, now });
      } else {
        id = Number(
          this.db
            .prepare(
              `INSERT INTO jobs (source, source_job_id, dedupe_key, title, company, location, remote_type, salary_min,
               salary_max, currency, posted_at, url, description, first_seen_at, last_seen_at)
               VALUES (@source, @sourceJobId, @key, @title, @company, @location, @remoteType, @salaryMin,
               @salaryMax, @currency, @postedAt, @url, @description, @now, @now)`,
            )
            .run({ ...job, key, now }).lastInsertRowid,
        );
        this.setStatus(id, 'new', now);
      }
      this.db
        .prepare('INSERT OR IGNORE INTO job_sources (source, source_job_id, job_id, url) VALUES (?, ?, ?, ?)')
        .run(job.source, job.sourceJobId, id, job.url);
      return { id, added: !existing };
    })();
  }

  list({ query, sort, descending, includeIds }: ListJobs, profile: SearchProfile, now = Date.now()): JobPage {
    const fromLiveSearch = new Set(includeIds);
    const cutoff =
      query.postedWithinDays === null ? null : new Date(now - query.postedWithinDays * DAY).toISOString();
    const rows = this.db.prepare(`${SUMMARY}, j.description ${FROM}`).all() as SearchRow[];
    let hidden = 0;
    const matches = rows.filter((job) => {
      if (query.remoteTypes.length > 0 && !query.remoteTypes.includes(job.remoteType)) return false;
      if (cutoff !== null && (job.postedAt ?? job.firstSeenAt) < cutoff) return false;
      if (!matchesSalary(job, query)) return false;
      if (!fromLiveSearch.has(job.id)) {
        if (query.locations.length > 0 && !query.locations.some((l) => matchesPlace(job, l))) return false;
        if (!matchesKeywords(job, query.keywords)) return false;
      }
      if (passesProfile(job, profile)) return true;
      hidden++;
      return false;
    });

    const value = (j: SearchRow): string | number | null =>
      sort === 'score'
        ? j.score
        : sort === 'date'
          ? (j.postedAt ?? j.firstSeenAt)
          : sort === 'salary'
            ? (j.salaryMax ?? j.salaryMin)
            : j.company.toLowerCase();
    // Listings without a value sort last in both directions.
    matches.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x === null || y === null) return x === y ? a.id - b.id : x === null ? 1 : -1;
      if (x === y) return a.id - b.id;
      return (x < y ? -1 : 1) * (descending ? -1 : 1);
    });
    return { jobs: matches.slice(0, MAX_ROWS).map(toSummary), total: matches.length, hidden };
  }

  /** The tracker: every job in the pipeline, plus the best untriaged ones so that column stays usable. */
  board(profile: SearchProfile, newLimit = 25): { jobs: JobSummary[]; newTotal: number } {
    const tracked = this.db
      .prepare(`${SUMMARY} ${FROM} WHERE st.status <> 'new' ORDER BY s.score IS NULL, s.score DESC, j.id`)
      .all() as SummaryRow[];
    const fresh = (
      this.db
        .prepare(
          `${SUMMARY}, j.description ${FROM} WHERE st.status = 'new' ORDER BY s.score IS NULL, s.score DESC, j.id`,
        )
        .all() as SearchRow[]
    ).filter((j) => passesProfile(j, profile));
    return { jobs: [...fresh.slice(0, newLimit), ...tracked].map(toSummary), newTotal: fresh.length };
  }

  get(id: number, niceToHave: string[] = []): JobDetail | null {
    const row = this.db
      .prepare(
        `${SUMMARY}, j.description, j.last_seen_at AS lastSeenAt, s.matched_terms AS matched, s.missing_terms AS missing
         ${FROM} WHERE j.id = ?`,
      )
      .get(id) as
      (SearchRow & { lastSeenAt: string; matched: string | null; missing: string | null }) | undefined;
    if (!row) return null;
    const text = searchable(`${row.title} . ${row.description}`);
    return {
      ...toSummary(row),
      url: row.url,
      description: row.description,
      lastSeenAt: row.lastSeenAt,
      matched: JSON.parse(row.matched ?? '[]'),
      missing: JSON.parse(row.missing ?? '[]'),
      niceToHave: niceToHave.map((term) => ({ term, found: containsPhrase(text, term) })),
      notes: this.db
        .prepare(
          'SELECT id, job_id AS jobId, body, created_at AS createdAt FROM notes WHERE job_id = ? ORDER BY id DESC',
        )
        .all(id) as Note[],
      history: this.db
        .prepare('SELECT status, at FROM status_events WHERE job_id = ? ORDER BY at, id')
        .all(id) as StatusEvent[],
    };
  }

  setStatus(id: number, status: Status, now = new Date().toISOString()): void {
    this.db.transaction(() => {
      const current = this.db.prepare('SELECT status FROM job_status WHERE job_id = ?').pluck().get(id);
      if (current === status) return;
      this.db
        .prepare(
          `INSERT INTO job_status (job_id, status, updated_at) VALUES (?, ?, ?)
           ON CONFLICT (job_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
        )
        .run(id, status, now);
      this.db.prepare('INSERT INTO status_events (job_id, status, at) VALUES (?, ?, ?)').run(id, status, now);
    })();
  }

  setNextAction(id: number, date: string | null): void {
    this.db.prepare('UPDATE job_status SET next_action_date = ? WHERE job_id = ?').run(date, id);
  }

  addNote(jobId: number, body: string, now = new Date().toISOString()): void {
    this.db.prepare('INSERT INTO notes (job_id, body, created_at) VALUES (?, ?, ?)').run(jobId, body, now);
  }

  deleteNote(noteId: number): void {
    this.db.prepare('DELETE FROM notes WHERE id = ?').run(noteId);
  }

  count(): number {
    return this.db.prepare('SELECT count(*) FROM jobs').pluck().get() as number;
  }

  /** Jobs worth exporting: anything you have moved along or written about. */
  trackedIds(): number[] {
    return this.db
      .prepare(
        `SELECT job_id FROM job_status WHERE status <> 'new' OR next_action_date IS NOT NULL
         OR job_id IN (SELECT job_id FROM notes) ORDER BY job_id`,
      )
      .pluck()
      .all() as number[];
  }

  /** Removes sample listings, except any a real source has since returned too. */
  removeSample(): number {
    return this.db.transaction(() => {
      const removed = this.db
        .prepare(
          `DELETE FROM jobs WHERE id IN (SELECT job_id FROM job_sources WHERE source = 'sample')
           AND id NOT IN (SELECT job_id FROM job_sources WHERE source <> 'sample')`,
        )
        .run().changes;
      this.db.prepare(`DELETE FROM job_sources WHERE source = 'sample'`).run();
      return removed;
    })();
  }
}
