import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  dialog,
  ipcMain,
  nativeTheme,
  net,
  Notification,
  safeStorage,
  type BrowserWindow,
} from 'electron';
import { EVENT_CHANNEL, REQUEST_CHANNEL, type AppEvent } from '@shared/api';
import type { SavedSearch } from '@shared/schemas';
import type { SearchRun } from '@shared/types';
import { Store } from './db';
import { createHandlers } from './ipc/handlers';
import { answer } from './ipc/request';
import { loadSample } from './sample';
import { Scheduler, worthNotifying } from './scheduler';
import { Secrets, type Keychain } from './secrets';
import { createLiveSources, runSearch } from './sources';
import { createWindow, lockDownWebContents } from './window';

// Development keeps its own data, so sample listings never mix with a real job search.
// The launcher (scripts/launch.mjs) runs the app from this folder for real use, and says so.
const realData = app.isPackaged || process.argv.includes('--real-data');
const customFolder = process.env.JOBSCOUT_DATA_DIR;
const dataFolder = customFolder ?? join(app.getPath('appData'), realData ? 'JobScout' : 'JobScout-dev');
mkdirSync(dataFolder, { recursive: true });
app.setPath('userData', dataFolder);
app.setAppUserModelId('com.paulhale.jobscout');

let window: BrowserWindow | null = null;
/** Kept so that a click still works: an unreferenced notification can be garbage collected while on screen. */
let lastNotification: Notification | undefined;

const keychain: Keychain = {
  async available() {
    // Without a desktop keyring, Linux falls back to a fixed password, which is no protection.
    if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
      return false;
    return safeStorage.isAsyncEncryptionAvailable();
  },
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  decrypt: async (data) => (await safeStorage.decryptStringAsync(data)).result,
};

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWindow);
  app.whenReady().then(start, fail);
}

function showWindow(): void {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function fail(error: unknown): void {
  dialog.showErrorBox('JobScout could not start', error instanceof Error ? error.message : String(error));
  app.exit(1);
}

async function start(): Promise<void> {
  const databaseFile = join(dataFolder, 'jobscout.db');
  const store = new Store(databaseFile);
  if (!realData && store.jobs.count() === 0) loadSample(store);

  const envFiles = [join(dataFolder, '.env'), ...(app.isPackaged ? [] : [join(app.getAppPath(), '.env')])];
  const secrets = new Secrets(join(dataFolder, 'keys.json'), envFiles, keychain);
  await secrets.load();

  // net.fetch follows the system's proxy settings. The other address is for tests against a local stand-in.
  const adzunaUrl = app.isPackaged ? undefined : process.env.JOBSCOUT_ADZUNA_URL;
  const sources = createLiveSources((url, init) => net.fetch(url, init), secrets.get, adzunaUrl);

  const send = (event: AppEvent) => {
    if (window && !window.isDestroyed()) window.webContents.send(EVENT_CHANNEL, event);
  };

  const runSaved = async (search: SavedSearch): Promise<SearchRun> => {
    const run = await runSearch(store, sources, search.query, search.id);
    const matches = worthNotifying(store, run.addedIds);
    const best = matches[0];
    if (best && Notification.isSupported()) {
      const notification = new Notification({
        title:
          matches.length === 1
            ? `New match for ${search.name}`
            : `${matches.length} new matches for ${search.name}`,
        body: `${best.title}, ${best.company} (score ${best.score})`,
      });
      notification.on('click', () => {
        showWindow();
        send({ type: 'open-job', id: best.id });
      });
      lastNotification?.removeAllListeners();
      lastNotification = notification;
      notification.show();
    }
    send({ type: 'jobs-changed' });
    return run;
  };

  const handlers = createHandlers({
    store,
    secrets,
    databaseFile,
    window: () => window,
    search: (query) => runSearch(store, sources, query),
    runSaved,
  });
  ipcMain.handle(REQUEST_CHANNEL, (event, method: unknown, input: unknown) => {
    // Only the app's own top-level page may ask for anything.
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame)
      return { ok: false, error: 'Request refused.' };
    return answer(handlers, method, input);
  });

  const hasKeys = () =>
    (!!secrets.get('ADZUNA_APP_ID') && !!secrets.get('ADZUNA_APP_KEY')) ||
    (!!secrets.get('USAJOBS_API_KEY') && !!secrets.get('USAJOBS_EMAIL'));
  const scheduler = new Scheduler(store, runSaved, hasKeys);
  scheduler.start();

  nativeTheme.themeSource = store.settings.get().theme;
  lockDownWebContents();
  const open = () => {
    window = createWindow();
    window.on('closed', () => (window = null));
  };
  open();
  void scheduler.tick();

  app.on('activate', () => {
    if (!window) open();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('will-quit', () => {
    scheduler.stop();
    store.close();
  });
}
