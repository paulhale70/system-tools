import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'csv-parse/sync';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Handlers } from '@shared/api';
import { DEFAULT_SETTINGS } from '@shared/schemas';
import { Store } from '../../src/main/db';
import { answer } from '../../src/main/ipc/request';
import { Scheduler, worthNotifying } from '../../src/main/scheduler';
import { Secrets, type Keychain } from '../../src/main/secrets';
import { exportCsv, exportJson, importJson } from '../../src/main/transfer';
import { job, query } from './helpers';

let store: Store;
beforeEach(() => {
  store = new Store(':memory:');
});

describe('export and import', () => {
  const fill = () => {
    const [a, b] = store.addJobs([
      job({
        title: '=HYPERLINK("x")',
        description: 'Line one\n"quoted", line two',
        url: 'https://example.com/a',
      }),
      job({ title: 'Untouched' }),
      job({ title: 'Noted' }),
    ]) as unknown as [{ id: number }, { id: number }];
    store.jobs.setStatus(a.id, 'applied');
    store.jobs.setNextAction(a.id, '2026-06-01');
    store.jobs.addNote(a.id, 'First, "note"');
    store.jobs.addNote(a.id, 'Second');
    return { a, b };
  };

  it('writes tracked listings to CSV that parses back, with formulas disarmed', () => {
    fill();
    const { text, count } = exportCsv(store);
    expect(count).toBe(1);
    const [row] = parse(text, { bom: true, columns: true }) as Record<string, string>[];
    expect(row).toMatchObject({
      title: `'=HYPERLINK("x")`,
      status: 'Applied',
      next_action_date: '2026-06-01',
    });
    expect(row?.notes).toContain('First, "note"');
    expect(row?.description).toBe('Line one\n"quoted", line two');
  });

  it('restores a JSON export into an empty database, and importing twice adds nothing', () => {
    fill();
    store.searches.save('Mine', query());
    const { text } = exportJson(store);
    const other = new Store(':memory:');
    importJson(other, text);
    expect(importJson(other, text)).toBe(1);
    expect(other.jobs.count()).toBe(1);
    const strip = (s: string) => ({ ...JSON.parse(s), exportedAt: '' });
    expect(strip(exportJson(other).text)).toEqual(strip(text));
  });

  it('keeps your own status when an import disagrees', () => {
    const { a } = fill();
    const { text } = exportJson(store);
    store.jobs.setStatus(a.id, 'offer');
    importJson(store, text);
    expect(store.jobs.get(a.id)?.status).toBe('offer');
  });

  it.each(['nope', '{}', '{"app":"JobScout","format":2}'])('rejects %s and changes nothing', (text) => {
    expect(() => importJson(store, text)).toThrow(/not/);
    expect(store.jobs.count()).toBe(0);
  });
});

describe('Secrets', () => {
  const keychain = (available = true): Keychain => ({
    available: async () => available,
    encrypt: async (t) => Buffer.from([...t].reverse().join('')),
    decrypt: async (b) => [...b.toString()].reverse().join(''),
  });
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'jobscout-'));
  });
  const make = (k = keychain()) => new Secrets(join(dir, 'keys.json'), [join(dir, '.env')], k);

  it('prefers a saved key to .env, survives a restart, and never writes it in plain text', async () => {
    writeFileSync(join(dir, '.env'), 'ADZUNA_APP_KEY=from-env\nUSAJOBS_EMAIL=\n');
    const first = make();
    expect(first.status()).toMatchObject({ ADZUNA_APP_KEY: 'env', USAJOBS_EMAIL: 'missing' });
    await first.set('ADZUNA_APP_KEY', 'saved-key');
    expect(readFileSync(join(dir, 'keys.json'), 'utf8')).not.toContain('saved-key');
    const second = make();
    await second.load();
    expect(second.get('ADZUNA_APP_KEY')).toBe('saved-key');
    second.clear('ADZUNA_APP_KEY');
    expect(second.get('ADZUNA_APP_KEY')).toBe('from-env');
  });

  it('refuses to save when there is no real keychain', async () => {
    await expect(make(keychain(false)).set('ADZUNA_APP_ID', 'x')).rejects.toThrow(/no keychain/);
  });

  it('treats an unreadable key as missing', async () => {
    writeFileSync(join(dir, 'keys.json'), '{"ADZUNA_APP_ID":"abc"}');
    const secrets = make({ ...keychain(), decrypt: () => Promise.reject(new Error('wrong user')) });
    await secrets.load();
    expect(secrets.status().ADZUNA_APP_ID).toBe('missing');
  });
});

describe('answer', () => {
  const setStatus = vi.fn(() => null);
  const handlers = { 'jobs.setStatus': setStatus } as unknown as Handlers;

  it('rejects unknown methods and invalid input before any handler runs', async () => {
    expect(await answer(handlers, 'constructor', {})).toMatchObject({ ok: false });
    expect(await answer(handlers, 'jobs.setStatus', { id: 1, status: 'hired' })).toMatchObject({ ok: false });
    expect(
      await answer(handlers, 'jobs.setStatus', { id: '1; DROP TABLE jobs', status: 'new' }),
    ).toMatchObject({
      ok: false,
    });
    expect(setStatus).not.toHaveBeenCalled();
  });

  it('turns a thrown error into a message', async () => {
    setStatus.mockImplementationOnce(() => {
      throw new Error('Nope');
    });
    expect(await answer(handlers, 'jobs.setStatus', { id: 1, status: 'new' })).toEqual({
      ok: false,
      error: 'Nope',
    });
  });
});

describe('Scheduler', () => {
  const setup = (autoRun: boolean, canRun = true) => {
    store.settings.save({ ...DEFAULT_SETTINGS, autoRun, autoRunHours: 2 });
    store.searches.save('S', query(), '2026-01-01T00:00:00.000Z');
    let now = Date.parse('2026-01-01T00:00:00.000Z');
    const run = vi.fn(async (s: { id: number }) =>
      store.searches.recordRun(s.id, [], new Date(now).toISOString()),
    );
    const daily = vi.fn(async () => undefined);
    const scheduler = new Scheduler(
      store,
      run,
      () => canRun,
      daily,
      () => now,
    );
    return {
      run,
      daily,
      tick: () => scheduler.tick(),
      advance: (hours: number) => (now += hours * 3_600_000),
    };
  };

  it('runs each search every N hours', async () => {
    const s = setup(true);
    await s.tick();
    s.advance(1.9);
    await s.tick();
    expect(s.run).toHaveBeenCalledTimes(1);
    s.advance(0.1);
    await s.tick();
    expect(s.run).toHaveBeenCalledTimes(2);
  });

  it('does nothing when turned off or when there are no keys', async () => {
    const off = setup(false);
    await off.tick();
    const noKeys = setup(true, false);
    await noKeys.tick();
    expect(off.run).not.toHaveBeenCalled();
    expect(noKeys.run).not.toHaveBeenCalled();
    // Turning off the repeated searches leaves the daily run alone.
    expect(off.daily).toHaveBeenCalledTimes(1);
    expect(noKeys.daily).not.toHaveBeenCalled();
  });
});

it('notifies only for listings at or above the threshold, best first', () => {
  store.resumes.save({ id: null, name: 'R', text: 'Python Jira' });
  store.settings.save({ ...DEFAULT_SETTINGS, notifyThreshold: 60 });
  const ids = store
    .addJobs([
      job({ title: 'Python', description: 'Docker' }),
      job({ title: 'Python Jira', description: '' }),
      job({ title: 'Docker', description: 'Python' }),
      job({ title: 'Python', company: 'B', description: 'Jira, unpaid' }),
    ])
    .map((r) => r.id);
  expect(worthNotifying(store, ids).map((j) => [j.title, j.score])).toEqual([
    ['Python Jira', 100],
    ['Python', 60],
  ]);
});
