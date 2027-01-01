import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { app, dialog, nativeTheme, shell, type BrowserWindow, type FileFilter } from 'electron';
import type { FileResult, Handlers, ImportResult } from '@shared/api';
import type { SavedSearch, SearchQuery } from '@shared/schemas';
import type { AppInfo, Job, SearchRun } from '@shared/types';
import type { DailyRunner } from '../daily';
import type { Store } from '../db';
import { localDay } from '../dates';
import { loadSample, removeSample } from '../sample';
import type { Secrets } from '../secrets';
import { ManualImportSource } from '../sources/manual';
import { exportCsv, exportJson, importJson } from '../transfer';

export interface Context {
  store: Store;
  secrets: Secrets;
  databaseFile: string;
  window: () => BrowserWindow | null;
  search: (query: SearchQuery) => Promise<SearchRun>;
  runSaved: (search: SavedSearch) => Promise<SearchRun>;
  daily: DailyRunner;
}

export function createHandlers(ctx: Context): Handlers {
  const { store, secrets } = ctx;

  const info = async (): Promise<AppInfo> => ({
    version: app.getVersion(),
    secrets: secrets.status(),
    keychainAvailable: await secrets.available(),
    dataFolder: app.getPath('userData'),
  });

  const requireJob = (id: number) => {
    const job = store.jobs.get(id);
    if (!job) throw new Error('That listing no longer exists.');
    return job;
  };

  /** Dialogs belong to the window, so they cannot open behind it. */
  const savePath = async (title: string, name: string, filter: FileFilter): Promise<string | null> => {
    const options = { title, defaultPath: name, filters: [filter] };
    const win = ctx.window();
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    return result.canceled || !result.filePath ? null : result.filePath;
  };

  const exportTo = async (name: string, filter: FileFilter, make: () => { text: string; count: number }) => {
    const path = await savePath('Export tracker and notes', name, filter);
    if (path === null) return { path, count: 0 };
    const { text, count } = make();
    writeFileSync(path, text, 'utf8');
    return { path, count };
  };

  const addManual = (jobs: Job[], problems: string[]): ImportResult & { ids: number[] } => {
    const results = store.addJobs(jobs);
    const added = results.filter((r) => r.added).length;
    return { added, merged: results.length - added, problems, ids: results.map((r) => r.id) };
  };

  return {
    'jobs.list': (input) => store.jobs.list(input, store.settings.get().profile),
    'jobs.board': () => store.jobs.board(store.settings.get().profile),
    'jobs.get': ({ id }) => store.jobs.get(id, store.settings.get().profile.niceToHave),
    'jobs.setStatus': ({ id, status }) => {
      requireJob(id);
      store.jobs.setStatus(id, status);
      return null;
    },
    'jobs.setNextAction': ({ id, date }) => {
      requireJob(id);
      store.jobs.setNextAction(id, date);
      return null;
    },
    'jobs.addNote': ({ id, body }) => {
      requireJob(id);
      store.jobs.addNote(id, body);
      return null;
    },
    'jobs.deleteNote': ({ noteId }) => {
      store.jobs.deleteNote(noteId);
      return null;
    },
    'jobs.openUrl': async ({ id }) => {
      const { url } = requireJob(id);
      // The interface names a job, never an address, and only web addresses are ever opened.
      if (!url || !/^https?:\/\//i.test(url)) throw new Error('This listing has no web address.');
      await shell.openExternal(url);
      return null;
    },
    'jobs.importText': async (job) => {
      const source = new ManualImportSource({ kind: 'form', job });
      const { ids, ...result } = addManual(await source.search(), source.problems);
      return { ...result, id: ids[0] as number };
    },
    'jobs.importCsv': async ({ csv }) => {
      const source = new ManualImportSource({ kind: 'csv', csv });
      const jobs = await source.search();
      const { added, merged, problems } = addManual(jobs, source.problems);
      return { added, merged, problems };
    },

    'search.run': ({ query }) => ctx.search(query),
    'searches.list': () => store.searches.list(),
    'searches.save': ({ name, query }) => store.searches.save(name, query),
    'searches.delete': ({ id }) => {
      store.searches.delete(id);
      return null;
    },
    'searches.run': ({ id }) => {
      const search = store.searches.get(id);
      if (!search) throw new Error('That saved search no longer exists.');
      return ctx.runSaved(search);
    },
    'searches.setEnabled': ({ id, enabled }) => {
      store.searches.setEnabled(id, enabled);
      return null;
    },

    'resumes.list': () => store.resumes.list(),
    'resumes.save': (input) => store.resumes.save(input),
    'resumes.setDefault': ({ id }) => {
      store.resumes.setDefault(id);
      return null;
    },
    'resumes.delete': ({ id }) => {
      store.resumes.delete(id);
      return null;
    },

    'dashboard.get': () => store.dashboard(),
    'daily.status': () => ctx.daily.status(),
    'daily.run': () => ctx.daily.run('manual'),
    'daily.openFolder': async () => {
      // The interface never names a folder. Creating it first also proves it is one, and not a program.
      const folder = ctx.daily.folder();
      mkdirSync(folder, { recursive: true });
      const problem = await shell.openPath(folder);
      if (problem) throw new Error(`Could not open ${folder}: ${problem}`);
      return null;
    },
    'daily.chooseFolder': async () => {
      const options = {
        title: 'Folder for the daily CSV files',
        defaultPath: ctx.daily.folder(),
        properties: ['openDirectory' as const, 'createDirectory' as const],
      };
      const win = ctx.window();
      const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
      const settings = store.settings.get();
      const folder = result.filePaths[0];
      return result.canceled || !folder
        ? settings
        : store.settings.save({ ...settings, dailyFolder: folder });
    },
    'daily.useDefaultFolder': () => store.settings.save({ ...store.settings.get(), dailyFolder: null }),
    'settings.get': () => store.settings.get(),
    'settings.save': (settings) => {
      nativeTheme.themeSource = settings.theme;
      return store.settings.save({ ...settings, dailyFolder: store.settings.get().dailyFolder });
    },

    'secrets.set': async ({ name, value }) => {
      await secrets.set(name, value);
      return info();
    },
    'secrets.clear': ({ name }) => {
      secrets.clear(name);
      return info();
    },
    'secrets.importEnv': async () => {
      await secrets.importEnv();
      return info();
    },
    'app.info': info,

    'data.loadSample': () => loadSample(store),
    'data.removeSample': () => removeSample(store),
    'data.exportCsv': () =>
      exportTo(`jobscout-${localDay()}.csv`, { name: 'CSV', extensions: ['csv'] }, () => exportCsv(store)),
    'data.exportJson': () =>
      exportTo(`jobscout-${localDay()}.json`, { name: 'JSON', extensions: ['json'] }, () =>
        exportJson(store),
      ),
    'data.importJson': async (): Promise<FileResult> => {
      const options = {
        title: 'Import a JobScout export',
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile' as const],
      };
      const win = ctx.window();
      const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
      const path = result.filePaths[0];
      if (result.canceled || !path) return { path: null, count: 0 };
      return { path, count: importJson(store, readFileSync(path, 'utf8')) };
    },
    'data.backup': async () => {
      const path = await savePath('Back up all data', `jobscout-backup-${localDay()}.db`, {
        name: 'JobScout database',
        extensions: ['db'],
      });
      if (path === null) return { path, count: 0 };
      if (resolve(path) === resolve(ctx.databaseFile))
        throw new Error('That is the file JobScout is using. Choose another name or folder.');
      // SQLite's own backup is safe while the database is open; copying the file might not be.
      await store.db.backup(path);
      return { path, count: store.jobs.count() };
    },
  };
}
