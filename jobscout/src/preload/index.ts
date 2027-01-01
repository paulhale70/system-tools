import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { EVENT_CHANNEL, REQUEST_CHANNEL, type AppEvent, type JobScoutApi } from '@shared/api';
import type { Method } from '@shared/schemas';

/** Every request the page can make. The compiler keeps this complete; the main process validates each input. */
const METHODS = Object.keys({
  'jobs.list': true,
  'jobs.board': true,
  'jobs.get': true,
  'jobs.setStatus': true,
  'jobs.setNextAction': true,
  'jobs.addNote': true,
  'jobs.deleteNote': true,
  'jobs.openUrl': true,
  'jobs.importText': true,
  'jobs.importCsv': true,
  'search.run': true,
  'searches.list': true,
  'searches.save': true,
  'searches.delete': true,
  'searches.run': true,
  'searches.setEnabled': true,
  'resumes.list': true,
  'resumes.save': true,
  'resumes.setDefault': true,
  'resumes.delete': true,
  'dashboard.get': true,
  'daily.status': true,
  'daily.run': true,
  'daily.openFolder': true,
  'daily.chooseFolder': true,
  'daily.useDefaultFolder': true,
  'settings.get': true,
  'settings.save': true,
  'secrets.set': true,
  'secrets.clear': true,
  'secrets.importEnv': true,
  'app.info': true,
  'data.loadSample': true,
  'data.removeSample': true,
  'data.exportCsv': true,
  'data.exportJson': true,
  'data.importJson': true,
  'data.backup': true,
} satisfies Record<Method, true>);

const api: Record<string, unknown> = {
  onEvent(listener: (event: AppEvent) => void) {
    const forward = (_event: IpcRendererEvent, data: AppEvent) => listener(data);
    ipcRenderer.on(EVENT_CHANNEL, forward);
    return () => ipcRenderer.off(EVENT_CHANNEL, forward);
  },
};
for (const method of METHODS) {
  const [group, name] = method.split('.') as [string, string];
  const functions = (api[group] ??= {}) as Record<string, (input?: unknown) => Promise<unknown>>;
  functions[name] = (input) => ipcRenderer.invoke(REQUEST_CHANNEL, method, input);
}

contextBridge.exposeInMainWorld('jobscout', api as unknown as JobScoutApi);
