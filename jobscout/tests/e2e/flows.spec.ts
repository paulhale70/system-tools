import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './app';

const column = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('region', { name, exact: true });

test('search, save, move through the pipeline, add a note, export CSV, and keep it all after a restart', async ({
  scout,
}) => {
  let { page } = scout;
  const row = page.getByRole('row').filter({ hasText: 'AI Data Specialist' });

  await test.step('search by keyword', async () => {
    await expect(page.getByRole('row').filter({ hasText: 'QA Engineer' }).first()).toBeVisible();
    for (const term of ['QA engineer', 'test engineer', 'validation engineer', 'data annotation'])
      await page.getByRole('button', { name: `Remove ${term}` }).click();
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(row).toBeVisible();
  });

  await test.step('see why it scored what it did, and save it', async () => {
    await row.click();
    const listing = page.getByRole('region', { name: 'Listing', exact: true });
    await expect(listing.getByRole('group', { name: 'In your resume' })).toContainText('Python');
    await expect(listing.getByRole('group', { name: 'Missing from your resume' })).toContainText(
      'prompt writing',
    );
    await listing.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(row).toBeVisible();
    await expect(listing.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
  });

  await test.step('move it: drag, then the card menu', async () => {
    await scout.open('Tracker');
    const card = page.getByRole('article', { name: 'AI Data Specialist' });
    await expect(column(page, 'Saved').getByRole('article', { name: 'AI Data Specialist' })).toBeVisible();
    await card.dragTo(column(page, 'Applied'), {
      steps: 10,
      sourcePosition: { x: 20, y: 14 },
      targetPosition: { x: 60, y: 90 },
    });
    await expect(column(page, 'Applied').getByRole('article', { name: 'AI Data Specialist' })).toBeVisible();
    await page.getByLabel('Move AI Data Specialist to').selectOption('Interviewing');
    await expect(
      column(page, 'Interviewing').getByRole('article', { name: 'AI Data Specialist' }),
    ).toBeVisible();
  });

  await test.step('add a note', async () => {
    await page.getByRole('button', { name: 'AI Data Specialist' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Add a note').fill('Ask about "guidelines", then follow up');
    await dialog.getByRole('button', { name: 'Add note' }).click();
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Ask about' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
  });

  await test.step('export CSV', async () => {
    const file = join(scout.folder, 'out.csv');
    await scout.answerDialog(file);
    await scout.open('Settings');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    await expect(page.getByText(/^Exported \d+ listings to/)).toBeVisible();
    const csv = readFileSync(file, 'utf8');
    expect(csv).toContain('AI Data Specialist,Pinecrest Language Lab,Remote (US),remote,Interviewing');
    expect(csv).toContain('Ask about ""guidelines"", then follow up');
  });

  await test.step('restart', async () => {
    page = await scout.relaunch();
    await scout.open('Tracker');
    await expect(
      column(page, 'Interviewing').getByRole('article', { name: 'AI Data Specialist' }),
    ).toBeVisible();
  });
});

test('keyboard shortcuts', async ({ scout: { page } }) => {
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Keywords')).toBeFocused();
  // Typed letters go into the box, not to the shortcuts.
  await page.keyboard.type('jsan');
  await expect(page.getByLabel('Keywords')).toHaveValue('jsan');
  await page.getByLabel('Keywords').fill('');
  await page.getByLabel('Keywords').blur();

  const selected = page.locator('tr[aria-current]');
  await page.keyboard.press('j');
  const first = (await selected.locator('.rowlink').textContent()) ?? '';
  await page.keyboard.press('j');
  await expect(selected).not.toContainText(first);
  await page.keyboard.press('k');
  await expect(selected).toContainText(first);

  await page.getByRole('row').filter({ hasText: 'AI Data Specialist' }).click();
  await page.keyboard.press('s');
  await expect(page.getByText('Saved AI Data Specialist.')).toBeVisible();
  await page.keyboard.press('a');
  await expect(page.getByText('Marked AI Data Specialist as applied.')).toBeVisible();
  await page.keyboard.press('s');
  await expect(page.getByText('Already applied.')).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByLabel('Add a note')).toBeFocused();
});

test('sorting, resumes and adding listings by hand', async ({ scout }) => {
  const { page } = scout;
  const companies = page.locator('td.company');
  await page.getByRole('button', { name: 'Company' }).click();
  await expect(page.getByRole('columnheader', { name: 'Company' })).toHaveAttribute('aria-sort', 'ascending');
  const names = await companies.allInnerTexts();
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

  await page.getByRole('button', { name: 'Add listings by hand…' }).click();
  await page.getByLabel('Listing text').fill('Staff QA Engineer\nPython and Jira. Fully remote.');
  await expect(page.getByLabel('Title')).toHaveValue('Staff QA Engineer');
  await page.getByLabel('Company').fill('Pasted Co');
  await page.getByLabel('Web address').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Add listing', exact: true }).click();
  await expect(page.getByRole('alert').first()).toContainText('web address');
  await page.getByLabel('Web address').fill('https://example.com/pasted');
  await page.getByRole('button', { name: 'Add listing', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Staff QA Engineer' })).toContainText('Remote');

  await scout.open('Resumes');
  await page.getByRole('button', { name: 'New resume' }).click();
  await page.getByLabel('Name').fill('Java resume');
  await page.getByLabel('Resume as plain text').fill('Java');
  await page.getByRole('button', { name: 'Save resume' }).click();
  await page.getByRole('button', { name: 'Make Java resume the default' }).click();
  await expect(page.locator('header').getByText('Java resume')).toBeVisible();
});

test('JSON export, import and full backup', async ({ scout }) => {
  const { page, folder } = scout;
  await scout.open('Settings');
  const json = join(folder, 'out.json');
  await scout.answerDialog(json);
  await page.getByRole('button', { name: 'Export JSON' }).click();
  await expect(page.getByText(/^Exported/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove sample data' }).click();
  await expect(page.getByText('Removed 16 sample listings.')).toBeVisible();
  await page.getByRole('button', { name: 'Import JSON' }).click();
  await expect(page.getByText('Imported 8 listings.')).toBeVisible();
  writeFileSync(json, 'not json');
  await page.getByRole('button', { name: 'Import JSON' }).click();
  await expect(page.getByRole('alert')).toContainText('not valid JSON');

  const backup = join(folder, 'copy.db');
  await scout.answerDialog(backup);
  await page.getByRole('button', { name: 'Back up to a file' }).click();
  await expect(page.getByText(`Backed up to ${backup}`)).toBeVisible();
  expect(existsSync(backup)).toBe(true);
  expect(readFileSync(backup).subarray(0, 15).toString()).toBe('SQLite format 3');
});
