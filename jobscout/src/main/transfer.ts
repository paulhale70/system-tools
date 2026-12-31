import { z } from 'zod';
import { localDate, searchQuerySchema } from '@shared/schemas';
import {
  SOURCE_LABELS,
  REMOTE_TYPES,
  STATUSES,
  STATUS_LABELS,
  type JobDetail,
  type SourceId,
} from '@shared/types';
import type { Store } from './db';

/** Export and import of the tracker and notes. API keys live outside the database, so they cannot appear here. */

type Columns = [string, (j: JobDetail) => string | number | null][];

const sourceNames = (j: JobDetail) => j.sources.map((s) => SOURCE_LABELS[s]).join('; ');

const TRACKER_COLUMNS: Columns = [
  ['title', (j) => j.title],
  ['company', (j) => j.company],
  ['location', (j) => j.location],
  ['remote', (j) => j.remoteType],
  ['status', (j) => STATUS_LABELS[j.status]],
  ['next_action_date', (j) => j.nextActionDate],
  ['score', (j) => j.score],
  ['salary_min', (j) => j.salaryMin],
  ['salary_max', (j) => j.salaryMax],
  ['currency', (j) => j.currency],
  ['posted_at', (j) => j.postedAt],
  ['url', (j) => j.url],
  ['sources', sourceNames],
  ['notes', (j) => j.notes.map((n) => `${n.createdAt.slice(0, 10)}: ${n.body}`).join('\n')],
  ['description', (j) => j.description],
];

/** The daily file. Scripts and spreadsheets may rely on these names and their order. */
const DAILY_COLUMNS: Columns = [
  ['score', (j) => j.score],
  ['title', (j) => j.title],
  ['company', (j) => j.company],
  ['location', (j) => j.location],
  ['remote_type', (j) => j.remoteType],
  ['salary_min', (j) => j.salaryMin],
  ['salary_max', (j) => j.salaryMax],
  ['currency', (j) => j.currency],
  ['posted_at', (j) => j.postedAt],
  ['source', sourceNames],
  ['url', (j) => j.url],
  ['matched_terms', (j) => j.matched.map((t) => t.term).join('; ')],
  ['missing_terms', (j) => j.missing.map((t) => t.term).join('; ')],
  ['first_seen_at', (j) => j.firstSeenAt],
];

/** RFC 4180: CRLF line ends, and quotes around any field with a comma, quote or line break. */
function toCsv(columns: Columns, jobs: JobDetail[]): string {
  const rows = [columns.map(([name]) => name), ...jobs.map((j) => columns.map(([, get]) => get(j)))];
  // The byte order mark makes Excel read the file as UTF-8.
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** One row per job, best score first and unscored ones last. With no jobs, just the header. */
export function dailyCsv(jobs: JobDetail[]): string {
  return toCsv(
    DAILY_COLUMNS,
    [...jobs].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.id - b.id),
  );
}

function csvCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  // Listings come from outside. A leading = + - or @ would run as a formula when a spreadsheet opens the file.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const trackedJobs = (store: Store): JobDetail[] =>
  store.jobs
    .trackedIds()
    .map((id) => store.jobs.get(id))
    .filter((j) => j !== null);

export function exportCsv(store: Store): { text: string; count: number } {
  const jobs = trackedJobs(store);
  return { text: toCsv(TRACKER_COLUMNS, jobs), count: jobs.length };
}

const isoTime = z.iso.datetime();
const jobSchema = z.object({
  source: z.enum(Object.keys(SOURCE_LABELS) as [SourceId, ...SourceId[]]),
  sourceJobId: z.string().min(1),
  title: z.string().min(1),
  company: z.string().min(1),
  location: z.string(),
  remoteType: z.enum(REMOTE_TYPES),
  salaryMin: z.number().int().nullable(),
  salaryMax: z.number().int().nullable(),
  currency: z.string().nullable(),
  postedAt: isoTime.nullable(),
  url: z.url({ protocol: /^https?$/ }).nullable(),
  description: z.string(),
  firstSeenAt: isoTime,
  status: z.enum(STATUSES),
  nextActionDate: localDate.nullable(),
  history: z.array(z.object({ status: z.enum(STATUSES), at: isoTime })),
  notes: z.array(z.object({ body: z.string().min(1), createdAt: isoTime })),
});
const exportSchema = z.object({
  app: z.literal('JobScout'),
  format: z.literal(1),
  exportedAt: isoTime,
  jobs: z.array(jobSchema),
  searches: z.array(z.object({ name: z.string().min(1).max(120), query: searchQuerySchema })),
});

export function exportJson(store: Store, now = new Date()): { text: string; count: number } {
  const origin = store.db.prepare('SELECT source, source_job_id AS sourceJobId FROM jobs WHERE id = ?');
  const jobs = trackedJobs(store).map((j) => ({ ...j, ...(origin.get(j.id) as object) }));
  // Parsing drops every field the format does not name.
  const data = exportSchema.parse({
    app: 'JobScout',
    format: 1,
    exportedAt: now.toISOString(),
    jobs,
    searches: store.searches.list(),
  });
  return { text: JSON.stringify(data, null, 2), count: jobs.length };
}

/** Adds an export to what is already here. Nothing you have is overwritten: a job you already track keeps its status. */
export function importJson(store: Store, text: string): number {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const parsed = exportSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`This is not a JobScout export (${issue?.path.join('.') || 'file'}: ${issue?.message}).`);
  }
  store.db.transaction(() => {
    const existingNames = new Set(store.searches.list().map((s) => s.name));
    for (const s of parsed.data.searches)
      if (!existingNames.has(s.name)) store.searches.save(s.name, s.query);
    const touched: number[] = [];
    for (const { status, history, notes, nextActionDate, firstSeenAt, ...job } of parsed.data.jobs) {
      const { id } = store.jobs.upsert(job, firstSeenAt);
      touched.push(id);
      const current = store.jobs.get(id);
      if (current?.status === 'new' && status !== 'new') {
        for (const event of history) store.jobs.setStatus(id, event.status, event.at);
        store.jobs.setStatus(id, status);
      }
      if (!current?.nextActionDate) store.jobs.setNextAction(id, nextActionDate);
      const have = new Set(current?.notes.map((n) => `${n.createdAt}|${n.body}`));
      for (const n of [...notes].reverse())
        if (!have.has(`${n.createdAt}|${n.body}`)) store.jobs.addNote(id, n.body, n.createdAt);
    }
    store.resumes.rescore(touched);
  })();
  return parsed.data.jobs.length;
}
