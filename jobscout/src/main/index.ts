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
import { DailyRunner, describeRun } from './daily';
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
const appName = realData ? 'JobScout' : 'JobScout-dev';
// `jobscout daily` does the daily run and leaves without opening a window. See docs/DAILY_RUN.md.
const headless = process.argv.slice(1).includes('daily');
const request = { daily: headless, force: process.argv.includes('--force') };
const customFolder = process.env.JOBSCOUT_DATA_DIR;
const dataFolder = customFolder ?? join(app.getPath('appData'), appName);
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

interface Running {
  show: () => void;
  /** Runs the `daily` command and says how it went. */
  daily: (force: boolean) => Promise<{ ok: boolean; message: string }>;
  finishHeadless: (code: number) => void;
}

if (!app.requestSingleInstanceLock(request)) {
  // The open app has been told, below, and does what was asked.
  if (headless) console.log('JobScout is already open, so it is doing the daily run. See its Dashboard.');
  app.quit();
} else {
  const running = app.whenReady().then(start);
  running.catch(fail);
  app.on('second-instance', (_event, _argv, _folder, data) => {
    const asked = data as Partial<typeof request> | undefined;
    running
      .then(async (jobScout) => {
        if (asked?.daily) await jobScout.daily(asked.force === true);
        else jobScout.show();
      })
      .catch((error: unknown) => console.error('Request from another JobScout failed:', error));
  });
  if (headless)
    running
      .then(async (jobScout) => {
        const { ok, message } = await jobScout.daily(request.force);
        console.log(message);
        jobScout.finishHeadless(ok ? 0 : 1);
      })
      .catch(fail);
  else running.then((jobScout) => jobScout.show()).catch(fail);
}

function fail(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  // With nobody there to close it, a dialog would keep a scheduled run waiting for ever.
  if (headless) console.error(`JobScout could not do the daily run: ${message}`);
  else dialog.showErrorBox('JobScout could not start', message);
  app.exit(1);
}

async function start(): Promise<Running> {
  if (headless) app.dock?.hide();
  let headlessBusy = headless;
  const databaseFile = join(dataFolder, 'jobscout.db');
  const store = new Store(databaseFile);
  store.dailyRuns.closeInterrupted();
  if (!realData && store.jobs.count() === 0) loadSample(store);

  const envFiles = [join(dataFolder, '.env'), ...(app.isPackaged ? [] : [join(app.getAppPath(), '.env')])];
  const secrets = new Secrets(join(dataFolder, 'keys.json'), envFiles, keychain);
  await secrets.load();

  // Only tests set these, to reach a local stand-in. The installed app ignores them.
  const { JOBSCOUT_ADZUNA_URL: adzuna, JOBSCOUT_USAJOBS_URL: usajobs } = process.env;
  const sources = createLiveSources(
    // net.fetch follows the system's proxy settings.
    (url, init) => net.fetch(url, init),
    secrets.get,
    app.isPackaged ? {} : { adzuna, usajobs },
  );

  const send = (event: AppEvent) => {
    if (window && !window.isDestroyed()) window.webContents.send(EVENT_CHANNEL, event);
  };

  const show = () => {
    // Started by cron, with no screen. A window nobody can see would keep this process open for ever.
    if (app.commandLine.getSwitchValue('ozone-platform') === 'headless') return;
    if (!window) {
      if (headless) void app.dock?.show();
      scheduler.start();
      window = createWindow();
      window.on('closed', () => (window = null));
      return;
    }
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };

  /** Resolves once the system has the notification, so that a run without a window does not leave too early. */
  let notified: Promise<unknown> = Promise.resolve();
  const notify = (addedIds: number[], from: string) => {
    const matches = worthNotifying(store, addedIds);
    const best = matches[0];
    if (!best || !Notification.isSupported()) return;
    const notification = new Notification({
      title: matches.length === 1 ? `New match ${from}` : `${matches.length} new matches ${from}`,
      body: `${best.title}, ${best.company} (score ${best.score})`,
    });
    notification.on('click', () => {
      show();
      send({ type: 'open-job', id: best.id });
    });
    lastNotification?.removeAllListeners();
    lastNotification = notification;
    notified = new Promise<void>((resolve) => {
      notification.once('show', () => resolve());
      notification.once('failed', () => resolve());
      setTimeout(resolve, 3000);
    });
    notification.show();
  };

  const runSaved = async (search: SavedSearch): Promise<SearchRun> => {
    const run = await runSearch(store, sources, search.query, search.id);
    notify(run.addedIds, `for ${search.name}`);
    send({ type: 'jobs-changed' });
    return run;
  };

  const hasKeys = () =>
    (!!secrets.get('ADZUNA_APP_ID') && !!secrets.get('ADZUNA_APP_KEY')) ||
    (!!secrets.get('USAJOBS_API_KEY') && !!secrets.get('USAJOBS_EMAIL'));

  const daily = new DailyRunner({
    store,
    search: (search) => runSearch(store, sources, search.query, search.id),
    defaultFolder: join(app.getPath('home'), appName, 'exports'),
    hasKeys,
    onStart: () => send({ type: 'jobs-changed' }),
    onFinish: (_run, addedIds) => {
      notify(addedIds, 'from the daily run');
      send({ type: 'jobs-changed' });
    },
  });

  const handlers = createHandlers({
    store,
    secrets,
    databaseFile,
    window: () => window,
    search: (query) => runSearch(store, sources, query),
    runSaved,
    daily,
  });
  ipcMain.handle(REQUEST_CHANNEL, (event, method: unknown, input: unknown) => {
    // Only the app's own top-level page may ask for anything.
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame)
      return { ok: false, error: 'Request refused.' };
    return answer(handlers, method, input);
  });

  const scheduler = new Scheduler(store, runSaved, hasKeys, () => daily.runIfDue());

  nativeTheme.themeSource = store.settings.get().theme;
  lockDownWebContents();

  app.on('activate', show);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !headlessBusy) app.quit();
  });
  app.on('will-quit', () => {
    scheduler.stop();
    store.close();
  });

  return {
    show,
    daily: async (force) => {
      const done = force ? null : daily.finishedToday();
      if (done)
        return {
          ok: true,
          message: `Today's run is already done. Add --force to run again.\nFile: ${done.file}`,
        };
      const run = await daily.run('command');
      await notified;
      return { ok: run.status !== 'failed', message: describeRun(run) };
    },
    finishHeadless: (code) => {
      headlessBusy = false;
      // Someone opened JobScout during the run, so from here on it is an ordinary app.
      if (window) return;
      scheduler.stop();
      store.close();
      app.exit(code);
    },
  };
}
