import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'csv-parse/sync';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, settingsSchema } from '@shared/schemas';
import type { Job, SearchRun } from '@shared/types';
import { DailyRunner } from '../../src/main/daily';
import { Store } from '../../src/main/db';
import { runSearch } from '../../src/main/sources';
import { SourceError, type JobSource } from '../../src/main/sources/types';
import { dailyCsv } from '../../src/main/transfer';
import { job, query } from './helpers';

const HEADER =
  'score,title,company,location,remote_type,salary_min,salary_max,currency,posted_at,source,url,matched_terms,missing_terms,first_seen_at';

let store: Store;
beforeEach(() => {
  store = new Store(':memory:');
});

describe('dailyCsv', () => {
  const csvOf = (...jobs: Job[]) =>
    dailyCsv(
      store
        .addJobs(jobs)
        .map((r) => store.jobs.get(r.id))
        .filter((j) => j !== null),
    );
  const rows = (text: string) => parse(text, { bom: true, columns: true }) as Record<string, string>[];

  it('is a byte order mark and the header row when there are no jobs', () => {
    expect(dailyCsv([])).toBe(`\uFEFF${HEADER}\r\n`);
    expect([...Buffer.from(dailyCsv([])).subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('writes the exact bytes RFC 4180 asks for', () => {
    const text = csvOf(
      job({
        title: 'Engineer, "QA"',
        company: 'Two\nLines',
        location: 'Zürich — 東京',
        remoteType: 'hybrid',
        salaryMin: 90000,
        salaryMax: 120000,
        currency: 'USD',
        postedAt: '2026-05-01T00:00:00.000Z',
        url: 'https://example.com/a?b=1,2',
      }),
    );
    const seen = store.jobs.get(1)?.firstSeenAt;
    expect(text).toBe(
      `\uFEFF${HEADER}\r\n,"Engineer, ""QA""","Two\nLines",Zürich — 東京,hybrid,90000,120000,USD,` +
        `2026-05-01T00:00:00.000Z,Adzuna,"https://example.com/a?b=1,2",,,${seen}\r\n`,
    );
  });

  it.each([
    ['commas', 'A, B,, C'],
    ['quotes', 'the "best" "" one"'],
    ['line feeds', 'one\ntwo'],
    ['Windows line ends', 'one\r\ntwo'],
    ['a lone carriage return', 'one\rtwo'],
    ['accents, other scripts and emoji', 'Ingénieur 工程师 Инженер 🧪'],
    ['all of them', '"é",\r\n"工",🧪'],
  ])('keeps %s intact in every text column', (_what, text) => {
    const parsed = rows(csvOf(job({ title: `x${text}`, company: text, location: text }), job()));
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ title: `x${text}`, company: text, location: text });
  });

  it('leaves the description out, whatever is in it', () => {
    const text = csvOf(job({ description: 'SECRET "quoted",\nnext line' }));
    expect(text).not.toContain('SECRET');
    expect(rows(text)).toHaveLength(1);
  });

  it('puts the best score first, with the terms behind it', () => {
    store.resumes.save({ id: null, name: 'R', text: 'Python Jira' });
    const parsed = rows(
      csvOf(...['Docker', 'Python Jira', 'Python Docker'].map((title) => job({ title, description: '' }))),
    );
    expect(parsed.map((r) => r.title)).toEqual(['Python Jira', 'Python Docker', 'Docker']);
    expect(parsed[0]).toMatchObject({ score: '100', matched_terms: 'Jira; Python' });
    expect(parsed[1]?.missing_terms).toContain('Docker');
  });

  it('disarms text a spreadsheet would run as a formula', () => {
    expect(rows(csvOf(job({ title: '=1+1' })))[0]?.title).toBe(`'=1+1`);
  });
});

describe('DailyRunner', () => {
  let folder: string;
  let now: Date;
  let adzuna: JobSource['search'];
  let usajobs: JobSource['search'];
  const finished = vi.fn();
  let runner: DailyRunner;
  const file = () => join(folder, 'jobscout-daily-2026-05-04.csv');
  const titles = () =>
    (parse(readFileSync(file()), { bom: true, columns: true }) as { title: string }[])
      .map((r) => r.title)
      .sort();

  beforeEach(() => {
    finished.mockClear();
    folder = join(mkdtempSync(join(tmpdir(), 'jobscout-')), 'new', 'exports');
    now = new Date(2026, 4, 4, 8, 0);
    adzuna = async () => [job({ title: 'A' })];
    usajobs = async () => [];
    store.searches.save('S', query());
    const sources = {
      adzuna: { id: 'adzuna' as const, search: () => adzuna(query()) },
      usajobs: { id: 'usajobs' as const, search: () => usajobs(query()) },
    };
    runner = new DailyRunner({
      store,
      search: (s): Promise<SearchRun> => runSearch(store, sources, s.query, s.id),
      defaultFolder: folder,
      hasKeys: () => true,
      onFinish: finished,
      now: () => now,
    });
  });

  it('creates the folder, writes the file and logs the run', async () => {
    const known = job({ title: 'Known' });
    store.addJobs([known]);
    adzuna = async () => [known, job({ title: 'A' })];
    const run = await runner.run('command');
    expect(run).toMatchObject({
      date: '2026-05-04',
      trigger: 'command',
      status: 'ok',
      startedAt: now.toISOString(),
      endedAt: now.toISOString(),
      searches: 1,
      found: 2,
      added: 1,
      duplicates: 1,
      problems: [],
      file: file(),
    });
    expect(titles()).toEqual(['A']);
    expect(readdirSync(folder)).toEqual(['jobscout-daily-2026-05-04.csv']);
    expect(store.dailyRuns.recent(5)).toEqual([run]);
    expect(finished).toHaveBeenCalledWith(run, [2]);
  });

  it('writes just the header when nothing is new', async () => {
    adzuna = async () => [];
    expect((await runner.run('command')).status).toBe('ok');
    expect(readFileSync(file(), 'utf8')).toBe(`\uFEFF${HEADER}\r\n`);
  });

  it('writes the other results when one source fails, and names it once', async () => {
    store.searches.save('T', query());
    usajobs = async () => {
      throw new SourceError('auth', 'Rejected');
    };
    expect(await runner.run('schedule')).toMatchObject({
      status: 'partial',
      problems: [{ source: 'usajobs', kind: 'auth', message: 'Rejected' }],
    });
    expect(titles()).toEqual(['A']);
  });

  it('does not call a source without a key a failure', async () => {
    usajobs = async () => {
      throw new SourceError('not_configured', 'No key');
    };
    expect(await runner.run('schedule')).toMatchObject({
      status: 'ok',
      problems: [{ kind: 'not_configured' }],
    });
  });

  it('still writes the file when every source fails', async () => {
    adzuna = usajobs = async () => {
      throw new SourceError('network', 'Offline');
    };
    expect(await runner.run('schedule')).toMatchObject({ status: 'failed', file: file() });
    expect(titles()).toEqual([]);
  });

  it('skips searches that are turned off', async () => {
    store.searches.setEnabled(1, false);
    adzuna = vi.fn(async () => []);
    expect(await runner.run('command')).toMatchObject({ status: 'failed', searches: 0 });
    expect(adzuna).not.toHaveBeenCalled();
    expect(titles()).toEqual([]);
    expect(runner.status().blocked).toBe('no_searches');
  });

  it('keeps earlier listings in the file when it runs twice in a day', async () => {
    await runner.run('schedule');
    adzuna = async () => [job({ title: 'B' })];
    await runner.run('manual');
    expect(titles()).toEqual(['A', 'B']);
  });

  it('reports a file it cannot write, and includes its listings next time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mkdirSync(join(folder, 'jobscout-daily-2026-05-04.csv', 'in the way'), { recursive: true });
    const run = await runner.run('schedule');
    expect(run).toMatchObject({ status: 'failed', added: 1, file: null, problems: [{ kind: 'file' }] });
    expect(readdirSync(folder)).toHaveLength(1);

    const other = join(folder, 'other');
    store.settings.save({ ...DEFAULT_SETTINGS, dailyFolder: other });
    adzuna = async () => [];
    await runner.run('manual');
    expect(readFileSync(join(other, 'jobscout-daily-2026-05-04.csv'), 'utf8')).toMatch(/\r\n,A,/);
  });

  it('joins a run already under way instead of starting a second', async () => {
    const [a, b] = await Promise.all([runner.run('schedule'), runner.run('manual')]);
    expect(a).toBe(b);
    expect(store.dailyRuns.recent(5)).toHaveLength(1);
  });

  it('marks a run that was cut short', () => {
    store.dailyRuns.start('2026-05-04', 'schedule', now.toISOString());
    store.dailyRuns.closeInterrupted();
    expect(store.dailyRuns.recent(1)).toMatchObject([{ status: 'failed', problems: [{ kind: 'setup' }] }]);
  });

  describe('runIfDue', () => {
    const count = () => store.dailyRuns.recent(20).length;
    const at = async (day: number, hours: number, minutes = 0) => {
      now = new Date(2026, 4, day, hours, minutes);
      await runner.runIfDue();
    };

    it('runs once a day at the set time, and catches up when late', async () => {
      await at(4, 6, 59);
      expect(count()).toBe(0);
      await at(4, 7);
      await at(4, 7, 1);
      await at(4, 23, 59);
      expect(count()).toBe(1);
      await at(5, 6);
      expect(count()).toBe(1);
      await at(5, 14);
      expect(count()).toBe(2);
    });

    it('tries a failed run again after an hour', async () => {
      const works = adzuna;
      adzuna = usajobs = async () => {
        throw new SourceError('network', 'Offline');
      };
      await at(4, 7);
      await at(4, 7, 30);
      expect(count()).toBe(1);
      adzuna = works;
      await at(4, 8);
      await at(4, 10);
      expect(count()).toBe(2);
    });

    it('counts a run by command, but not one by hand before the set time', async () => {
      now = new Date(2026, 4, 4, 0, 30);
      await runner.run('manual');
      await at(4, 7, 0);
      expect(count()).toBe(2);
      now = new Date(2026, 4, 5, 6, 50);
      await runner.run('command');
      await at(5, 7, 0);
      expect(count()).toBe(3);
    });

    it('does nothing when turned off', async () => {
      store.settings.save({ ...DEFAULT_SETTINGS, dailyRun: false });
      await at(4, 9);
      expect(count()).toBe(0);
    });
  });
});

it('refuses times that do not exist', () => {
  const ok = (dailyTime: string) => settingsSchema.safeParse({ ...DEFAULT_SETTINGS, dailyTime }).success;
  expect(['00:00', '23:59'].map(ok)).toEqual([true, true]);
  expect(['24:00', '7:00', '07:60', ''].map(ok)).toEqual([false, false, false, false]);
});
