import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'csv-parse/sync';
import { expect, test as base } from './app';

const root = join(__dirname, '../..');
const fixture = (name: string) => readFileSync(join(root, 'fixtures', name));
const KEYS = 'ADZUNA_APP_ID=id\nADZUNA_APP_KEY=k\nUSAJOBS_API_KEY=k\nUSAJOBS_EMAIL=me@example.com\n';
const HEADER =
  'score,title,company,location,remote_type,salary_min,salary_max,currency,posted_at,source,url,matched_terms,missing_terms,first_seen_at';

const state = { usajobsFails: false, requests: 0, home: '', env: {} as Record<string, string> };

/** Both job APIs, answering from the fixtures, and a home folder of its own for ~/JobScout/exports. */
const test = base.extend({
  args: ['--real-data'],
  // eslint-disable-next-line no-empty-pattern
  env: async ({}, use) => {
    const server = createServer((req, res) => {
      state.requests++;
      const usajobs = req.url?.startsWith('/api/search');
      res.statusCode = usajobs && state.usajobsFails ? 401 : 200;
      res.end(fixture(usajobs ? 'usajobs-response.json' : 'adzuna-response.json'));
    }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const home = mkdtempSync(join(tmpdir(), 'jobscout-home-'));
    const env = { JOBSCOUT_ADZUNA_URL: url, JOBSCOUT_USAJOBS_URL: url, HOME: home, USERPROFILE: home };
    Object.assign(state, { usajobsFails: false, requests: 0, home, env });
    await use(env);
    server.close();
    rmSync(home, { recursive: true, force: true });
  },
});

/** Runs the real command, as Task Scheduler, launchd or cron would. */
function daily(dataFolder: string, ...options: string[]): Promise<{ code: number; output: string }> {
  const args = [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), root, 'daily', '--real-data'];
  const env = { ...process.env, ...state.env, JOBSCOUT_DATA_DIR: dataFolder };
  return new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    execFile(require('electron') as unknown as string, [...args, ...options], { env }, (error, stdout) =>
      resolve({ code: error ? Number(error.code ?? -1) : 0, output: stdout }),
    );
  });
}

const exportsFolder = () => join(state.home, 'JobScout', 'exports');
function dailyFile(): { text: string; rows: Record<string, string>[] } {
  const files = readdirSync(exportsFolder());
  expect(files).toEqual([expect.stringMatching(/^jobscout-daily-\d{4}-\d\d-\d\d\.csv$/)]);
  const text = readFileSync(join(exportsFolder(), files[0] as string), 'utf8');
  return { text, rows: parse(text, { bom: true, columns: true }) as Record<string, string>[] };
}

test('the daily command writes the day’s file without opening a window', async ({ scout }) => {
  writeFileSync(join(scout.folder, '.env'), KEYS);
  await scout.page.evaluate(async () => {
    await window.jobscout.resumes.save({ id: null, name: 'Mine', text: 'QA engineer. Python, Jira.' });
    await window.jobscout.searches.save({
      name: 'QA',
      query: {
        keywords: ['QA engineer'],
        locations: [],
        remoteTypes: [],
        postedWithinDays: null,
        salaryMin: null,
        salaryMax: null,
        includeUnknownSalary: true,
        sources: ['adzuna', 'usajobs'],
      },
    });
  });
  await scout.electron.close();

  state.usajobsFails = true;
  const first = await daily(scout.folder);
  expect(first.output).toContain('a source failed');
  expect(first.output).toContain('Found 2, new 2, duplicates 0.');
  expect(first.output).toContain('USAJobs rejected the API key.');
  expect(first.code).toBe(0);
  const { text, rows } = dailyFile();
  expect(text.startsWith(`\uFEFF${HEADER}\r\n`)).toBe(true);
  expect(text).not.toContain('Write test plans');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    title: 'QA Engineer',
    company: 'Live Listing Labs',
    location: 'Seattle, WA',
    salary_min: '95001',
    salary_max: '120000',
    currency: 'USD',
    posted_at: '2026-05-04T18:07:39.000Z',
    source: 'Adzuna',
    url: 'https://www.adzuna.com/land/ad/4400000001',
  });
  expect(rows[0]?.matched_terms).toContain('Python');
  expect(Number(rows[0]?.score)).toBeGreaterThan(Number(rows[1]?.score));

  // Once a day: asking again does nothing, unless forced. Then the file gains what is new and loses nothing.
  const sent = state.requests;
  expect((await daily(scout.folder)).output).toContain('already done');
  expect(state.requests).toBe(sent);
  state.usajobsFails = false;
  const forced = await daily(scout.folder, '--force');
  expect(forced.output).toContain('Found 4, new 2, duplicates 2.');
  expect(dailyFile().rows.map((r) => r.source)).toEqual(
    expect.arrayContaining(['Adzuna', 'Adzuna', 'USAJobs', 'USAJobs']),
  );

  // The app shows the last run, whoever started it.
  await scout.relaunch();
  await scout.open('Dashboard');
  const card = scout.page.getByRole('region', { name: 'Daily run' });
  await expect(card.getByRole('status')).toContainText('found 4 listings, 2 new, 2 duplicates.');
});

test('Run now, and a daily command while the app is open', async ({ scout }) => {
  const { page, electron } = scout;
  await electron.evaluate(({ shell, Notification }) => {
    const seen: string[] = [];
    Object.assign(globalThis, { seen });
    shell.openPath = async (path) => (seen.push(path), '');
    Notification.isSupported = () => true;
    Notification.prototype.show = function () {
      seen.push(this.title);
    };
  });
  await page.evaluate(() =>
    window.jobscout.resumes.save({ id: null, name: 'Mine', text: 'QA engineer. Python, Jira, hardware.' }),
  );
  await page.getByLabel('Name for this search').fill('Off');
  await page.getByRole('button', { name: 'Save search' }).click();
  await page.getByLabel('Include in the daily run: Off').uncheck();

  await scout.open('Dashboard');
  const card = page.getByRole('region', { name: 'Daily run' });
  await expect(card).toContainText('No daily run yet.');
  await expect(card).toContainText('save a search on the Search screen');
  await card.getByRole('button', { name: 'Run now' }).click();
  await expect(card.getByRole('status')).toContainText('No saved search is turned on');
  expect(dailyFile().text).toBe(`\uFEFF${HEADER}\r\n`);

  // The open app takes over from the command, and tells its page.
  writeFileSync(join(scout.folder, '.env'), KEYS);
  await page.evaluate(async () => {
    const reply = await window.jobscout.searches.list();
    const search = reply.ok ? reply.data[0] : undefined;
    if (!search) throw new Error('No search');
    const query = { ...search.query, keywords: ['QA engineer'], locations: [] };
    await window.jobscout.searches.save({ name: 'Off', query });
    await window.jobscout.searches.setEnabled({ id: search.id, enabled: true });
    await window.jobscout.settings.get().then((r) => {
      if (r.ok) return window.jobscout.settings.save({ ...r.data, notifyThreshold: 1 });
    });
  });
  const handedOver = await daily(scout.folder);
  expect(handedOver).toMatchObject({ code: 0, output: expect.stringContaining('already open') });
  await expect(card.getByRole('status')).toContainText('found 4 listings, 4 new, 0 duplicates.');
  expect(dailyFile().rows).toHaveLength(4);

  await card.getByRole('button', { name: 'Open the export folder' }).click();
  const seen = () => electron.evaluate(() => (globalThis as unknown as { seen: string[] }).seen);
  await expect.poll(seen).toEqual([expect.stringMatching(/from the daily run$/), exportsFolder()]);

  // Settings: the time, and a folder that only the dialog can change.
  await scout.open('Settings');
  await page.getByLabel('Time of the daily run').fill('18:30');
  await page.getByLabel('Time of the daily run').blur();
  const chosen = join(state.home, 'Chosen');
  await scout.answerDialog(chosen);
  await page.getByRole('button', { name: 'Choose folder…' }).click();
  await expect(page.getByText(chosen, { exact: true })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const r = await window.jobscout.settings.get();
    return r.ok ? window.jobscout.settings.save({ ...r.data, dailyFolder: '/somewhere/else' }) : r;
  });
  expect(saved).toMatchObject({ ok: true, data: { dailyTime: '18:30', dailyFolder: chosen } });
});
