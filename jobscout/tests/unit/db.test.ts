import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/schemas';
import { Store } from '../../src/main/db';
import { weekStart } from '../../src/main/db/dashboard';
import { migrate, MIGRATIONS } from '../../src/main/db/migrations';
import { SearchesRepo } from '../../src/main/db/searches';
import { loadSample, removeSample } from '../../src/main/sample';
import { job, listing, noProfile, query } from './helpers';

let store: Store;
beforeEach(() => {
  store = new Store(':memory:');
});
const add = (...jobs: Parameters<Store['addJobs']>[0]) => store.addJobs(jobs).map((r) => r.id);
const titles = (
  over: Parameters<typeof listing>[0],
  more: Parameters<typeof listing>[1] = {},
  profile = noProfile,
) => store.jobs.list(listing(over, more), profile).jobs.map((j) => j.title);

describe('migrations', () => {
  it('upgrades an existing file without losing data', () => {
    const db = new Database(':memory:');
    migrate(db);
    db.exec(`INSERT INTO settings VALUES ('a', '1')`);
    migrate(db, [...MIGRATIONS, 'ALTER TABLE jobs ADD COLUMN extra TEXT']);
    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length + 1);
    expect(db.prepare('SELECT value FROM settings').pluck().get()).toBe('1');
  });

  it('undoes a migration that fails part way', () => {
    const db = new Database(':memory:');
    migrate(db);
    expect(() => migrate(db, [...MIGRATIONS, 'CREATE TABLE extra (x); SELECT * FROM nope;'])).toThrow();
    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);
    expect(db.prepare(`SELECT count(*) FROM sqlite_master WHERE name = 'extra'`).pluck().get()).toBe(0);
  });

  it('refuses a file from a newer version', () => {
    const db = new Database(':memory:');
    db.pragma('user_version = 999');
    expect(() => migrate(db)).toThrow(/newer version/);
  });

  it('keeps data between launches', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jobscout-'));
    const first = new Store(join(dir, 'a.db'));
    first.addJobs([job()]);
    first.close();
    const second = new Store(join(dir, 'a.db'));
    expect(second.jobs.count()).toBe(1);
    second.close();
    expect(readdirSync(dir)).toEqual(['a.db']);
  });
});

it('keeps searches saved before the daily run existed, and includes them in it', () => {
  const db = new Database(':memory:');
  migrate(db, MIGRATIONS.slice(0, 1));
  db.prepare(`INSERT INTO searches (name, query, created_at) VALUES ('Old', ?, '2026-01-01')`).run(
    JSON.stringify(listing().query),
  );
  migrate(db);
  expect(new SearchesRepo(db).list()).toMatchObject([{ name: 'Old', enabled: true }]);
});

describe('deduplication', () => {
  it('merges the same job from two sources and keeps the first record', () => {
    const [a] = add(
      job({ title: 'QA Engineer', company: 'Acme, Inc.', location: 'Seattle, WA', salaryMin: 90000 }),
    );
    const [b] = add(
      job({
        source: 'usajobs',
        title: 'QA  engineer',
        company: 'ACME',
        location: 'Seattle, King County, Washington',
        salaryMin: 1,
        salaryMax: 2,
        url: 'https://example.com/b',
      }),
    );
    expect(b).toBe(a);
    const merged = store.jobs.get(a as number);
    expect(merged).toMatchObject({
      company: 'Acme, Inc.',
      salaryMin: 90000,
      salaryMax: null,
      url: 'https://example.com/b',
    });
    expect(merged?.sources.sort()).toEqual(['adzuna', 'usajobs']);
  });

  it('keeps same-named cities in different states apart', () => {
    add(job({ title: 'QA', location: 'Portland, OR' }), job({ title: 'QA', location: 'Portland, ME' }));
    expect(store.jobs.count()).toBe(2);
  });

  it('recognizes a listing whose title changed at the source', () => {
    add(job({ sourceJobId: 'x', title: 'QA' }), job({ sourceJobId: 'x', title: 'QA (updated)' }));
    expect(store.jobs.count()).toBe(1);
  });

  it('takes a longer description and scores it again', () => {
    store.resumes.save({ id: null, name: 'R', text: 'Python' });
    const [id] = add(job({ title: 'Jira', description: '' }));
    expect(store.jobs.get(id as number)?.score).toBe(0);
    add(job({ source: 'manual', title: 'Jira', description: 'Python' }));
    expect(store.jobs.get(id as number)?.score).toBe(40);
  });
});

describe('filters', () => {
  it('matches keywords in the title in any order, or as a phrase in the description', () => {
    add(
      job({ title: 'Engineer, Quality Assurance' }),
      job({ title: 'Technician', description: 'Works with a QA engineer' }),
      job({ title: 'Civil Engineer', description: 'Some QA' }),
    );
    expect(titles({ keywords: ['QA engineer'] })).toEqual(['Engineer, Quality Assurance', 'Technician']);
  });

  it('understands a metro area, its suburbs, and remote', () => {
    add(
      job({ title: 'a', location: 'Bellevue, WA' }),
      job({ title: 'b', location: 'Portland, OR' }),
      job({ title: 'c', location: 'Austin, TX', remoteType: 'remote' }),
      job({ title: 'd', location: 'Auburn, AL' }),
    );
    expect(titles({ locations: ['Seattle, WA metro area'] })).toEqual(['a']);
    expect(titles({ locations: ['Seattle, WA metro area', 'Remote (US)'] })).toEqual(['a', 'c']);
    expect(titles({ locations: ['Portland, Oregon'] })).toEqual(['b']);
  });

  it('filters by salary overlap and by listings that give none', () => {
    add(
      job({ title: 'low', salaryMin: 40000, salaryMax: 50000 }),
      job({ title: 'none' }),
      job({ title: 'ok', salaryMin: 80000, salaryMax: 120000 }),
    );
    expect(titles({ salaryMin: 100000 })).toEqual(['none', 'ok']);
    expect(titles({ salaryMin: 100000, includeUnknownSalary: false })).toEqual(['ok']);
    expect(titles({ salaryMax: 60000, includeUnknownSalary: false })).toEqual(['low']);
  });

  it('applies must-have and exclude terms and reports how many were hidden', () => {
    add(
      job({ title: 'a', description: 'Commission-only' }),
      job({ title: 'b', description: 'Python' }),
      job({ title: 'c' }),
    );
    const page = store.jobs.list(listing(), {
      ...noProfile,
      exclude: ['commission only'],
      mustHave: ['python'],
    });
    expect(page.jobs.map((j) => j.title)).toEqual(['b']);
    expect(page.hidden).toBe(2);
  });

  it('keeps live results the source matched, but still applies the other filters', () => {
    const ids = add(
      job({ title: 'Tester', location: 'Yakima, WA' }),
      job({ title: 'Other', remoteType: 'onsite' }),
    );
    expect(titles({ keywords: ['nurse'], remoteTypes: ['unknown'] }, { includeIds: ids })).toEqual([
      'Tester',
    ]);
  });

  it('sorts listings without a value last in both directions', () => {
    add(job({ title: 'none' }), job({ title: 'low', salaryMax: 1 }), job({ title: 'high', salaryMax: 2 }));
    expect(titles({}, { sort: 'salary' })).toEqual(['high', 'low', 'none']);
    expect(titles({}, { sort: 'salary', descending: false })).toEqual(['low', 'high', 'none']);
  });

  it('filters by date, using the day a listing was first seen when it has none', () => {
    add(job({ title: 'old', postedAt: '2020-01-01T00:00:00.000Z' }), job({ title: 'undated' }));
    expect(titles({ postedWithinDays: 7 })).toEqual(['undated']);
  });
});

describe('resumes', () => {
  it('makes the first the default and moves the default when it is deleted', () => {
    const a = store.resumes.save({ id: null, name: 'A', text: 'Python' });
    const b = store.resumes.save({ id: null, name: 'B', text: 'Jira' });
    expect([a.isDefault, b.isDefault]).toEqual([true, false]);
    store.resumes.delete(a.id);
    expect(store.resumes.getDefault()?.id).toBe(b.id);
  });

  it('rescores when the default changes or its text is edited', () => {
    const [id] = add(job({ title: 'Python', description: '' })) as [number];
    const a = store.resumes.save({ id: null, name: 'A', text: 'Python' });
    const b = store.resumes.save({ id: null, name: 'B', text: 'Jira' });
    expect(store.jobs.get(id)?.score).toBe(100);
    store.resumes.setDefault(b.id);
    expect(store.jobs.get(id)?.score).toBe(0);
    store.resumes.setDefault(a.id);
    store.resumes.save({ id: a.id, name: 'A', text: 'Java' });
    expect(store.jobs.get(id)?.score).toBe(0);
  });
});

describe('dashboard', () => {
  const now = new Date(2026, 4, 13, 12); // A Wednesday.
  it('starts weeks on Monday', () => {
    expect(weekStart(now)).toEqual(new Date(2026, 4, 11));
    expect(weekStart(new Date(2026, 4, 17, 23))).toEqual(new Date(2026, 4, 11));
  });

  it('counts applications once, at their first date, and ignores a card moved back', async () => {
    const { dashboard } = await import('../../src/main/db/dashboard');
    const [a, b, c] = add(job(), job(), job()) as [number, number, number];
    const lastWeek = new Date(2026, 4, 5).toISOString();
    const thisWeek = new Date(2026, 4, 12).toISOString();
    store.jobs.setStatus(a, 'applied', lastWeek);
    store.jobs.setStatus(a, 'interviewing', thisWeek);
    store.jobs.setStatus(b, 'applied', thisWeek);
    store.jobs.setStatus(b, 'saved', thisWeek);
    store.jobs.setStatus(c, 'applied', thisWeek);
    store.jobs.setStatus(c, 'closed', thisWeek);
    const d = dashboard(store.db, now);
    expect(d.appliedThisWeek).toBe(1);
    expect(d.applicationsByWeek.slice(-2).map((w) => w.count)).toEqual([1, 1]);
    expect(d.funnel.map((f) => f.count)).toEqual([3, 2, 1, 0]);
    expect(d.interviewing).toBe(1);
  });
});

describe('sample data', () => {
  it('loads once, looks useful with the default profile, and can be removed', () => {
    expect(loadSample(store).added).toBe(16);
    expect(loadSample(store)).toMatchObject({ added: 0, merged: 16 });
    const { profile } = DEFAULT_SETTINGS;
    const page = store.jobs.list(
      listing({ keywords: profile.keywords, locations: profile.locations }),
      profile,
    );
    expect(page.total).toBeGreaterThanOrEqual(6);
    expect(page.jobs[0]?.score).toBeGreaterThanOrEqual(70);
    expect(removeSample(store).removed).toBe(16);
    expect(store.resumes.list()).toEqual([]);
  });

  it('keeps a sample listing that a real source also returned', () => {
    loadSample(store);
    add(job({ title: 'AI Data Specialist', company: 'Pinecrest Language Lab', location: 'Remote' }));
    expect(removeSample(store).removed).toBe(15);
    expect(store.jobs.count()).toBe(1);
  });
});

it('replaces a saved search with the same name', () => {
  store.searches.save('Mine', query({ keywords: ['a'] }));
  store.searches.save('Mine', query({ keywords: ['b'] }));
  expect(store.searches.list().map((s) => s.query.keywords)).toEqual([['b']]);
});
