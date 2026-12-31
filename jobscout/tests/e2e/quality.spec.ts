import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './app';

for (const theme of ['Light', 'Dark'])
  test(`${theme.toLowerCase()} theme passes the WCAG AA checks on every screen`, async ({ scout }) => {
    const { page } = scout;
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page })
        .setLegacyMode(true)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        violations.map(
          (v) => `${where}: ${v.id} ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join(' | ')}`,
        ),
      ).toEqual([]);
    };

    await scout.open('Settings');
    await page.getByLabel(theme, { exact: true }).check();
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe(theme === 'Light' ? 'rgb(244, 246, 244)' : 'rgb(18, 24, 21)');
    await check('settings');
    for (const screen of ['Tracker', 'Dashboard', 'Resumes', 'Search']) {
      await scout.open(screen);
      await expect(page.locator('main section').first()).toBeVisible();
      await check(screen);
    }
    await page.getByRole('button', { name: 'Search online' }).click();
    await page.getByRole('row').nth(1).click();
    await expect(page.getByRole('group', { name: 'In your resume' })).toBeVisible();
    for (const summary of await page.locator('.job summary').all()) await summary.click();
    await check('listing');
    await page.getByRole('button', { name: 'Add listings by hand…' }).click();
    await check('import dialog');
  });

test('the page is isolated from Node and stays on its own page', async ({ scout: { page, electron } }) => {
  expect(await page.evaluate(() => [typeof require, typeof process, typeof module])).toEqual(
    Array(3).fill('undefined'),
  );
  const url = page.url();
  await page.evaluate(() => {
    window.open('https://example.com');
    location.href = 'https://example.com';
  });
  await page.waitForTimeout(300);
  expect(page.url()).toBe(url);
  expect(await electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
  // The content policy blocks the page itself from sending data anywhere.
  expect(
    await page.evaluate(() =>
      fetch('https://example.com').then(
        () => 'sent',
        () => 'blocked',
      ),
    ),
  ).toBe('blocked');
});
