import type { JobScoutApi } from '../../src/shared/api';
import { expect, test } from './app';

test.use({ args: ['--real-data'] });

test('opened by the launcher, the app starts without sample listings', async ({ scout }) => {
  const reply = await scout.page.evaluate(() =>
    (window as unknown as { jobscout: JobScoutApi }).jobscout.data.loadSample(),
  );
  // Nothing would be added if the listings were already there.
  expect(reply).toMatchObject({ ok: true, data: { added: 16 } });
});
