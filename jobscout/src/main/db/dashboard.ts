import type { Database } from 'better-sqlite3';
import type { ScoredTerm } from '@shared/scoring';
import {
  SOURCE_LABELS,
  STATUS_LABELS,
  type CountRow,
  type DashboardData,
  type SourceId,
  type Status,
} from '@shared/types';

const RANK: Record<Exclude<Status, 'closed'>, number> = {
  new: 0,
  saved: 1,
  applied: 2,
  interviewing: 3,
  offer: 4,
};
const WEEKS_SHOWN = 12;

/** Monday 00:00 local time of the week containing `date`, moved by whole weeks. */
export function weekStart(date: Date, offsetWeeks = 0): Date {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday + offsetWeeks * 7);
}

export function dashboard(db: Database, now = new Date()): DashboardData {
  const one = (sql: string, ...args: unknown[]) =>
    db
      .prepare(sql)
      .pluck()
      .get(...args) as number;
  const monday = weekStart(now).toISOString();

  const events = db
    .prepare(
      `SELECT e.job_id AS jobId, e.status, e.at, st.status AS current FROM status_events e
       JOIN job_status st ON st.job_id = e.job_id ORDER BY e.at, e.id`,
    )
    .all() as { jobId: number; status: Status; at: string; current: Status }[];

  /**
   * How far each job got, and when it was first applied to. A job that is still open counts at its current status,
   * so a card dragged too far and back is not counted. A closed job counts at the furthest stage it reached.
   */
  const reached = new Map<number, number>();
  const appliedAt = new Map<number, string>();
  for (const e of events) {
    const open = e.current !== 'closed';
    const rank = e.current !== 'closed' ? RANK[e.current] : e.status !== 'closed' ? RANK[e.status] : 0;
    reached.set(e.jobId, open ? rank : Math.max(rank, reached.get(e.jobId) ?? 0));
    const isApplication = e.status !== 'closed' && RANK[e.status] >= RANK.applied;
    if (isApplication && (!open || rank >= RANK.applied) && !appliedAt.has(e.jobId))
      appliedAt.set(e.jobId, e.at);
  }
  const ranks = [...reached.values()];
  const applied = [...appliedAt.values()];

  const applicationsByWeek: CountRow[] = [];
  for (let i = WEEKS_SHOWN - 1; i >= 0; i--) {
    const start = weekStart(now, -i);
    const [from, to] = [start.toISOString(), weekStart(now, 1 - i).toISOString()];
    applicationsByWeek.push({
      label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      count: applied.filter((at) => at >= from && at < to).length,
    });
  }

  const keywords = new Map<string, CountRow>();
  const matched = db
    .prepare(
      'SELECT matched_terms FROM scores WHERE resume_id = (SELECT id FROM resumes WHERE is_default = 1)',
    )
    .pluck()
    .all() as string[];
  for (const json of matched)
    for (const t of JSON.parse(json) as ScoredTerm[])
      if (t.kind !== 'word') {
        const key = t.term.toLowerCase();
        const row = keywords.get(key) ?? { label: t.term, count: 0 };
        // Skills carry their usual capitals (SQL), plain title words do not.
        if (t.term !== key) row.label = t.term;
        row.count++;
        keywords.set(key, row);
      }

  return {
    totalJobs: one('SELECT count(*) FROM jobs'),
    newThisWeek: one('SELECT count(*) FROM jobs WHERE first_seen_at >= ?', monday),
    appliedThisWeek: applied.filter((at) => at >= monday).length,
    interviewing: one(`SELECT count(*) FROM job_status WHERE status = 'interviewing'`),
    applicationsByWeek,
    funnel: (['saved', 'applied', 'interviewing', 'offer'] as const).map((s) => ({
      label: STATUS_LABELS[s],
      count: ranks.filter((r) => r >= RANK[s]).length,
    })),
    topKeywords: [...keywords.values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 10),
    sources: (
      db
        .prepare(
          'SELECT source, count(DISTINCT job_id) AS count FROM job_sources GROUP BY source ORDER BY count DESC, source',
        )
        .all() as { source: SourceId; count: number }[]
    ).map((r) => ({ label: SOURCE_LABELS[r.source], count: r.count })),
    recentRuns: (
      db
        .prepare(
          `SELECT r.at, coalesce(s.name, 'Search') AS name, r.source, r.found, r.added, r.error
           FROM search_runs r LEFT JOIN searches s ON s.id = r.search_id ORDER BY r.id DESC LIMIT 8`,
        )
        .all() as DashboardData['recentRuns']
    ).map((r) => ({ ...r, source: SOURCE_LABELS[r.source as SourceId] })),
  };
}
