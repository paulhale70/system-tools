import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Store } from '../../src/main/db';
import { runSearch } from '../../src/main/sources';
import { AdzunaSource } from '../../src/main/sources/adzuna';
import { HttpClient, type Fetch } from '../../src/main/sources/http';
import { ManualImportSource, parseSalary } from '../../src/main/sources/manual';
import { SourceError, type JobSource } from '../../src/main/sources/types';
import { UsaJobsSource } from '../../src/main/sources/usajobs';
import { detectRemoteType } from '@shared/places';
import { job, query } from './helpers';

const fixture = (name: string) => readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8');
const KEY = 'top-secret-key';
const secret = () => KEY;

/** An HTTP client on a fake clock, answering with each reply in turn and then repeating the last. */
function client(replies: (() => Response | Promise<Response>)[], perMinute = 100) {
  let clock = 0;
  const waits: number[] = [];
  let i = 0;
  const fetch = vi.fn<Fetch>(async () => (replies[Math.min(i++, replies.length - 1)] as () => Response)());
  const http = new HttpClient({
    label: 'Test',
    fetch,
    perMinute,
    now: () => clock,
    random: () => 1,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });
  return { http, fetch, waits };
}
const ok = (body: string) => () => new Response(body);
const status =
  (code: number, headers = {}) =>
  () =>
    new Response('', { status: code, headers });
const offline = () => {
  throw new TypeError(`fetch failed for https://x/?app_key=${KEY}`);
};

describe('HttpClient', () => {
  it('retries with exponential backoff, then succeeds', async () => {
    const c = client([offline, status(503), ok('{"a":1}')]);
    await expect(c.http.getJson('u')).resolves.toEqual({ a: 1 });
    expect(c.waits).toEqual([1000, 2000]);
  });

  it('gives up after three retries, with a clear message and no key in it', async () => {
    const c = client([offline]);
    const error = await c.http.getJson(`https://x/?app_key=${KEY}`).catch((e) => e);
    expect(error).toMatchObject({ kind: 'network' });
    const e = error as Error;
    expect(`${e.message}${e.stack}${e.cause}`).not.toContain(KEY);
    expect(c.fetch).toHaveBeenCalledTimes(4);
  });

  it('waits as long as Retry-After asks, and gives up at once if that is too long', async () => {
    const short = client([status(429, { 'retry-after': '7' }), ok('{}')]);
    await short.http.getJson('u');
    expect(short.waits).toEqual([7000]);
    const long = client([status(429, { 'retry-after': '3600' })]);
    await expect(long.http.getJson('u')).rejects.toMatchObject({ kind: 'rate_limit' });
    expect(long.fetch).toHaveBeenCalledTimes(1);
  });

  it('does not retry a rejected key', async () => {
    const c = client([status(401)]);
    await expect(c.http.getJson('u')).rejects.toMatchObject({ kind: 'auth' });
    expect(c.fetch).toHaveBeenCalledTimes(1);
  });

  it('stays under the request limit, even when called at the same time', async () => {
    const c = client([ok('{}')], 2);
    await Promise.all([c.http.getJson('a'), c.http.getJson('b'), c.http.getJson('c')]);
    expect(c.waits).toEqual([60_000]);
  });

  it('reports an unreadable answer', async () => {
    await expect(client([ok('<html>')]).http.getJson('u')).rejects.toMatchObject({ kind: 'bad_response' });
  });
});

describe('AdzunaSource', () => {
  it('reads listings and builds the request', async () => {
    const c = client([ok(fixture('adzuna-response.json'))]);
    const jobs = await new AdzunaSource(c.http, secret).search(
      query({ keywords: ['QA engineer'], locations: ['Seattle, WA metro area'], postedWithinDays: 7 }),
    );
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      title: 'QA Engineer',
      company: 'Live Listing Labs',
      location: 'Seattle, WA',
      salaryMin: 95001,
      currency: 'USD',
      description: 'Write test plans & automate hardware tests in Python. Track defects in Jira…',
    });
    // An estimated salary is not shown as a real one, and only web links are kept.
    expect(jobs[1]).toMatchObject({ salaryMin: null, currency: null, url: null, remoteType: 'remote' });
    const url = new URL(c.fetch.mock.calls[0]?.[0] as string);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      what: 'QA engineer',
      where: 'Seattle, WA',
      distance: '60',
      max_days_old: '7',
    });
  });

  it('keeps only remote listings when the place is remote', async () => {
    const c = client([ok(fixture('adzuna-response.json'))]);
    const jobs = await new AdzunaSource(c.http, secret).search(query({ locations: ['Remote (US)'] }));
    expect(jobs.map((j) => j.title)).toEqual(['Validation Engineer (Remote)']);
  });

  it('asks for keys when there are none', async () => {
    const c = client([ok('{}')]);
    await expect(new AdzunaSource(c.http, () => undefined).search(query())).rejects.toMatchObject({
      kind: 'not_configured',
    });
    expect(c.fetch).not.toHaveBeenCalled();
  });

  it('keeps what it found before a failure', async () => {
    const c = client([ok(fixture('adzuna-response.json')), status(401)]);
    const error = await new AdzunaSource(c.http, secret)
      .search(query({ keywords: ['a', 'b', 'c'] }))
      .catch((e) => e);
    expect(error).toMatchObject({ kind: 'auth' });
    expect(error.partial).toHaveLength(2);
    expect(c.fetch).toHaveBeenCalledTimes(2);
  });
});

it('UsaJobsSource reads listings and sends the required headers', async () => {
  const c = client([ok(fixture('usajobs-response.json'))]);
  const jobs = await new UsaJobsSource(c.http, (n) =>
    n === 'USAJOBS_EMAIL' ? 'me@example.com' : KEY,
  ).search(query());
  expect(jobs[0]).toMatchObject({
    company: 'Naval Sea Systems Command',
    location: 'Bremerton, Washington; Keyport, Washington',
    salaryMin: 90000,
    salaryMax: 117000,
    description:
      'Test ship systems.\n\nWrite test plans\n\nQualifications: One year of specialized experience.',
  });
  expect(jobs[1]).toMatchObject({ remoteType: 'remote', salaryMin: 20 * 2087, sourceJobId: '800000002' });
  expect(c.fetch.mock.calls[0]?.[1].headers).toEqual({
    'User-Agent': 'me@example.com',
    'Authorization-Key': KEY,
  });
});

describe('ManualImportSource', () => {
  it('reads the example CSV', async () => {
    const source = new ManualImportSource({ kind: 'csv', csv: fixture('manual-import.csv') });
    const jobs = await source.search();
    expect(source.problems).toEqual([]);
    expect(jobs[0]).toMatchObject({
      company: 'Juniper Street Credit Union',
      salaryMin: 78000,
      remoteType: 'hybrid',
    });
    expect(jobs[1]).toMatchObject({ postedAt: null, remoteType: 'onsite' });
  });

  it('accepts other column names and reports bad rows without losing good ones', async () => {
    const csv = '\uFEFFJob Title,Employer,Pay,Link\nTester,Acme,$45/hr,ftp://x\n,Acme,,\n';
    const source = new ManualImportSource({ kind: 'csv', csv });
    const jobs = await source.search();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ title: 'Tester', salaryMin: 93600, url: null });
    expect(source.problems).toEqual(['Row 3: title is empty.']);
  });

  it.each(['a,b\n1,2', '"broken', ''])('explains an unusable file: %j', async (csv) => {
    const source = new ManualImportSource({ kind: 'csv', csv });
    expect(await source.search()).toEqual([]);
    expect(source.problems).toHaveLength(1);
  });

  it('reads salary ranges', () => {
    expect(parseSalary('$90K - $110K')).toEqual({ min: 90000, max: 110000 });
    expect(parseSalary('Competitive')).toEqual({ min: null, max: null });
  });
});

describe('runSearch', () => {
  const source = (id: 'adzuna' | 'usajobs', search: JobSource['search']): JobSource => ({ id, search });

  it('stores one source while reporting another that failed', async () => {
    const store = new Store(':memory:');
    const run = await runSearch(
      store,
      {
        adzuna: source('adzuna', async () => {
          throw new SourceError('rate_limit', 'Limit', [job()]);
        }),
        usajobs: source('usajobs', async () => [job({ source: 'usajobs' }), job({ description: 'Unpaid' })]),
      },
      query(),
    );
    expect(run.outcomes).toEqual([
      {
        source: 'adzuna',
        found: 1,
        added: 1,
        duplicates: 0,
        error: { kind: 'rate_limit', message: 'Limit' },
      },
      { source: 'usajobs', found: 2, added: 1, duplicates: 0, error: null },
    ]);
    expect(run.addedIds).toHaveLength(2);
    expect(store.dashboard().recentRuns).toHaveLength(2);
  });

  it('survives a source that breaks in an unexpected way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = source('adzuna', async () => {
      throw new Error('boom');
    });
    const run = await runSearch(new Store(':memory:'), { adzuna: broken, usajobs: broken }, query());
    expect(run.outcomes.map((o) => o.error?.kind)).toEqual(['unknown', 'unknown']);
  });
});

it.each([
  ['QA (Remote)', '', '', 'remote'],
  ['QA', 'Seattle', 'Fully remote team', 'remote'],
  ['QA', 'Seattle', 'Support our remote sites', 'unknown'],
  ['QA', 'Seattle', 'Test hybrid vehicles', 'unknown'],
  ['QA', 'Seattle', 'Hybrid schedule, 3 days', 'hybrid'],
  ['QA', 'Seattle', 'This is not a remote position', 'onsite'],
])('detects remote work: %s / %s / %s', (title, location, description, expected) =>
  expect(detectRemoteType({ title, location, description })).toBe(expected),
);
