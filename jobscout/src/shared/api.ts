import type { Input, Method, SavedSearch, Settings } from './schemas';
import type {
  AppInfo,
  DailyRun,
  DailyStatus,
  DashboardData,
  JobDetail,
  JobPage,
  JobSummary,
  Resume,
  SearchRun,
} from './types';

/** What a file dialog action did. `path` is null when the user cancelled. */
export interface FileResult {
  path: string | null;
  count: number;
}

export interface ImportResult {
  added: number;
  merged: number;
  /** One line per CSV row that could not be read. */
  problems: string[];
}

export interface Outputs {
  'jobs.list': JobPage;
  'jobs.board': { jobs: JobSummary[]; newTotal: number };
  'jobs.get': JobDetail | null;
  'jobs.setStatus': null;
  'jobs.setNextAction': null;
  'jobs.addNote': null;
  'jobs.deleteNote': null;
  'jobs.openUrl': null;
  'jobs.importText': ImportResult & { id: number };
  'jobs.importCsv': ImportResult;
  'search.run': SearchRun;
  'searches.list': SavedSearch[];
  'searches.save': SavedSearch;
  'searches.delete': null;
  'searches.run': SearchRun;
  'searches.setEnabled': null;
  'resumes.list': Resume[];
  'resumes.save': Resume;
  'resumes.setDefault': null;
  'resumes.delete': null;
  'dashboard.get': DashboardData;
  'daily.status': DailyStatus;
  'daily.run': DailyRun;
  'daily.openFolder': null;
  'daily.chooseFolder': Settings;
  'daily.useDefaultFolder': Settings;
  'settings.get': Settings;
  'settings.save': Settings;
  'secrets.set': AppInfo;
  'secrets.clear': AppInfo;
  'secrets.importEnv': AppInfo;
  'app.info': AppInfo;
  'data.loadSample': ImportResult;
  'data.removeSample': { removed: number };
  'data.exportCsv': FileResult;
  'data.exportJson': FileResult;
  'data.importJson': FileResult;
  'data.backup': FileResult;
}

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };
export type Handlers = { [M in Method]: (input: Input<M>) => Outputs[M] | Promise<Outputs[M]> };

/** The only channels that exist between the two processes. */
export const REQUEST_CHANNEL = 'jobscout:request';
export const EVENT_CHANNEL = 'jobscout:event';

export type AppEvent = { type: 'jobs-changed' } | { type: 'open-job'; id: number };

/** One method per request, e.g. `jobs.list` becomes `window.jobscout.jobs.list(input)`. */
type Group<M extends string> = M extends `${infer G}.${string}` ? G : never;
export type JobScoutApi = {
  [G in Group<Method>]: {
    [M in Method as M extends `${G}.${infer N}` ? N : never]: undefined extends Input<M>
      ? () => Promise<Reply<Outputs[M]>>
      : (input: Input<M>) => Promise<Reply<Outputs[M]>>;
  };
} & { onEvent: (listener: (event: AppEvent) => void) => () => void };
