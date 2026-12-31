import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { dedupeKey, detectRemoteType } from '@shared/places';
import type { ManualJob } from '@shared/schemas';
import { htmlToText } from '@shared/text';
import type { Job, RemoteType } from '@shared/types';
import { toIso, webUrl } from './adzuna';
import type { JobSource } from './types';

/** Column names other tools use for the same thing. */
const COLUMNS: Record<string, string[]> = {
  title: ['title', 'job title', 'position', 'role'],
  company: ['company', 'company name', 'employer', 'organization'],
  location: ['location', 'city', 'job location'],
  remote: ['remote', 'remote type', 'workplace', 'workplace type', 'work type'],
  salaryMin: ['salary min', 'min salary', 'minimum salary', 'salary from'],
  salaryMax: ['salary max', 'max salary', 'maximum salary', 'salary to'],
  salary: ['salary', 'pay', 'compensation'],
  postedAt: ['posted at', 'posted', 'date posted', 'date'],
  url: ['url', 'link', 'job url', 'job link'],
  description: ['description', 'job description', 'details'],
};

type ManualInput = { kind: 'form'; job: ManualJob } | { kind: 'csv'; csv: string };

/**
 * Listings the user types, pastes or loads from a CSV file, for sites with no public API. It has nothing to
 * query, so `search` returns everything it was given.
 */
export class ManualImportSource implements JobSource {
  readonly id = 'manual';
  /** Rows that could not be read, in words for the user. */
  readonly problems: string[] = [];

  constructor(private readonly input: ManualInput) {}

  async search(): Promise<Job[]> {
    return this.input.kind === 'form' ? [fromForm(this.input.job)] : this.fromCsv(this.input.csv);
  }

  private fromCsv(csv: string): Job[] {
    let rows: string[][];
    try {
      rows = parse(csv, {
        bom: true,
        relax_column_count: true,
        skip_empty_lines: true,
        trim: true,
      }) as string[][];
    } catch (error) {
      this.problems.push(
        `This file is not valid CSV: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return [];
    }
    const header = (rows.shift() ?? []).map((h) => h.toLowerCase().replace(/[_\s-]+/g, ' '));
    const column = (field: string) => header.findIndex((h) => COLUMNS[field]?.includes(h));
    const index = Object.fromEntries(Object.keys(COLUMNS).map((f) => [f, column(f)]));
    if (index.title === -1 || index.company === -1) {
      this.problems.push('The first row must name the columns, with at least "title" and "company".');
      return [];
    }
    const jobs: Job[] = [];
    rows.forEach((row, i) => {
      const cell = (field: string) => row[index[field] ?? -1] ?? '';
      const title = cell('title');
      const company = cell('company');
      if (!title || !company) {
        this.problems.push(`Row ${i + 2}: ${title ? 'company' : 'title'} is empty.`);
        return;
      }
      const range = parseSalary(cell('salary'));
      const description = htmlToText(cell('description'));
      const location = cell('location');
      jobs.push(
        finish({
          title,
          company,
          location,
          description,
          remoteType: parseRemote(cell('remote')) ?? detectRemoteType({ title, location, description }),
          salaryMin: parseSalary(cell('salaryMin')).min ?? range.min,
          salaryMax: parseSalary(cell('salaryMax')).min ?? range.max,
          postedAt: toIso(cell('postedAt') || undefined),
          url: webUrl(cell('url')),
        }),
      );
    });
    return jobs;
  }
}

function fromForm(form: ManualJob): Job {
  return finish({
    ...form,
    remoteType: form.remoteType === 'unknown' ? detectRemoteType(form) : form.remoteType,
    url: form.url || null,
    postedAt: null,
  });
}

/** The id comes from the content, so importing the same listing twice merges it. */
function finish(job: Omit<Job, 'source' | 'sourceJobId' | 'currency'>): Job {
  return {
    ...job,
    source: 'manual',
    sourceJobId: createHash('sha256').update(dedupeKey(job)).digest('hex').slice(0, 24),
    currency: job.salaryMin === null && job.salaryMax === null ? null : 'USD',
  };
}

function parseRemote(value: string): RemoteType | null {
  const v = value.toLowerCase().replace(/[\s-]/g, '');
  if (/^(remote|yes|true|fullyremote)$/.test(v)) return 'remote';
  if (v === 'hybrid') return 'hybrid';
  if (/^(onsite|inoffice|inperson|no|false)$/.test(v)) return 'onsite';
  return null;
}

/** Reads "$78,000", "80k", "$90K - $110K" and hourly rates such as "$45/hr" as yearly amounts. */
export function parseSalary(value: string): { min: number | null; max: number | null } {
  const hourly = /\/\s*(h|hr|hour)\b|\b(per|an) hour\b|\bhourly\b/i.test(value);
  const amounts = [...value.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi)].map(([, n, k]) => {
    const amount = Number((n as string).replace(/,/g, '')) * (k ? 1000 : 1);
    return Math.round(hourly ? amount * 2080 : amount);
  });
  return { min: amounts[0] ?? null, max: amounts[1] ?? null };
}
