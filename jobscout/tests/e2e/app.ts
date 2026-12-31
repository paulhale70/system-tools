import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test';

export interface JobScout {
  electron: ElectronApplication;
  page: Page;
  folder: string;
  open: (screen: string) => Promise<void>;
  /** Makes the next save or open dialog return this path, since tests cannot operate native dialogs. */
  answerDialog: (path: string) => Promise<void>;
  relaunch: () => Promise<Page>;
}

const root = join(__dirname, '../..');

export const test = base.extend<{ env: Record<string, string>; args: string[]; scout: JobScout }>({
  env: [{}, { option: true }],
  args: [[], { option: true }],
  scout: async ({ env, args }, use) => {
    const folder = mkdtempSync(join(tmpdir(), 'jobscout-e2e-'));
    const errors: string[] = [];
    const launch = async () => {
      const electron = await _electron.launch({
        // Chromium cannot sandbox itself when run as root, as in many CI containers.
        args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), root, ...args],
        env: { ...(process.env as Record<string, string>), JOBSCOUT_DATA_DIR: folder, ...env },
        colorScheme: null,
      });
      const page = await electron.firstWindow();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on(
        'console',
        (m) => m.type() === 'error' && !/example\.com/.test(m.text()) && errors.push(m.text()),
      );
      page.on('dialog', (d) => void d.accept());
      return { electron, page };
    };
    const scout: JobScout = {
      ...(await launch()),
      folder,
      open: (screen) => scout.page.locator('nav').getByRole('button', { name: screen }).click(),
      answerDialog: (path) =>
        scout.electron.evaluate(({ dialog }, filePath) => {
          dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
          dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
        }, path),
      relaunch: async () => {
        await scout.electron.close();
        Object.assign(scout, await launch());
        return scout.page;
      },
    };
    await use(scout);
    await scout.electron.close();
    rmSync(folder, { recursive: true, force: true });
    base.expect(errors, 'errors in the page').toEqual([]);
  },
});
export { expect } from '@playwright/test';
