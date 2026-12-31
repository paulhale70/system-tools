import { readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test } from './app';

const KEY = 'e2e-secret-key-1234';
const answer = readFileSync(join(__dirname, '../../fixtures/adzuna-response.json'));
let server: Server;
let failing = false;
const requests: URL[] = [];

/** Stands in for api.adzuna.com, so the real adapter, network and storage code run without a key. */
test.use({
  // eslint-disable-next-line no-empty-pattern
  env: async ({}, use) => {
    server = createServer((req, res) => {
      requests.push(new URL(req.url ?? '/', 'http://localhost'));
      res.statusCode = failing ? 401 : 200;
      res.end(failing ? '{}' : answer);
    }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    await use({ JOBSCOUT_ADZUNA_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    server.close();
  },
});

test('a live search stores results, and a failing source shows why', async ({ scout }) => {
  const { page, electron } = scout;
  writeFileSync(join(scout.folder, '.env'), `ADZUNA_APP_ID=id\nADZUNA_APP_KEY=${KEY}\n`);
  await electron.evaluate(({ Notification }) => {
    const shown: string[] = [];
    Object.assign(globalThis, { shown });
    Notification.isSupported = () => true;
    Notification.prototype.show = function () {
      shown.push(`${this.title} | ${this.body}`);
    };
  });

  await page.getByLabel('Name for this search').fill('Seattle QA');
  await page.getByRole('button', { name: 'Save search' }).click();
  await page.getByRole('button', { name: 'Run Seattle QA' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Adzuna:' })).toContainText(
    'found 2 listings, 2 new.',
  );
  await expect(page.getByRole('listitem').filter({ hasText: 'USAJobs:' })).toContainText(
    'Add them in Settings.',
  );
  await expect(page.getByRole('row').filter({ hasText: 'Live Listing Labs' })).toBeVisible();
  expect(requests[0]?.searchParams.get('what')).toBe('QA engineer');
  const shown = await electron.evaluate(() => (globalThis as unknown as { shown: string[] }).shown);
  expect(shown).toEqual([
    expect.stringMatching(/^New match for Seattle QA \| QA Engineer, Live Listing Labs/),
  ]);

  // The key works, but no reply to the page contains it.
  const info = await page.evaluate(() => window.jobscout.app.info());
  expect(info).toMatchObject({ ok: true, data: { secrets: { ADZUNA_APP_KEY: 'env' } } });
  expect(JSON.stringify(info)).not.toContain(KEY);

  failing = true;
  await page.getByRole('button', { name: 'Search online' }).click();
  await expect(page.getByText('Adzuna rejected the API key. Check it in Settings.')).toBeVisible();
  await expect(page.getByRole('row').nth(1)).toBeVisible();
});
