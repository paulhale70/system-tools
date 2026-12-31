import { create } from 'zustand';
import type { Reply } from '@shared/api';
import { queryFromProfile, type SearchQuery, type Settings, type SortKey } from '@shared/schemas';
import { STATUS_LABELS, type JobPage, type Resume, type SourceOutcome, type Status } from '@shared/types';

export const VIEWS = ['search', 'tracker', 'dashboard', 'resumes', 'settings'] as const;
export type View = (typeof VIEWS)[number];

/** Turns a reply into its data, or throws its message. */
export async function ask<T>(reply: Promise<Reply<T>>): Promise<T> {
  const r = await reply;
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

interface Toast {
  text: string;
  bad: boolean;
}

interface State {
  view: View;
  settings: Settings | null;
  resumes: Resume[];
  /** Goes up whenever listings, notes or scores change, so open screens read them again. */
  version: number;
  filters: SearchQuery | null;
  sort: SortKey;
  descending: boolean;
  /** What the last live search returned. Cleared when the keywords or places change. */
  liveIds: number[];
  page: JobPage | null;
  searching: boolean;
  outcomes: SourceOutcome[];
  selectedId: number | null;
  /** Goes up to ask the open listing to focus its note box. */
  noteRequest: number;
  toast: Toast | null;

  start: () => Promise<void>;
  setView: (view: View) => void;
  setFilters: (change: Partial<SearchQuery>) => void;
  setSort: (sort: SortKey) => void;
  loadPage: () => Promise<void>;
  search: () => Promise<void>;
  runSaved: (id: number, query: SearchQuery) => Promise<void>;
  select: (id: number | null) => void;
  step: (by: 1 | -1) => void;
  advance: (to: 'saved' | 'applied') => Promise<void>;
  setStatus: (id: number, status: Status) => Promise<void>;
  requestNote: () => void;
  saveSettings: (change: Partial<Settings>) => Promise<void>;
  chooseDailyFolder: (which: 'choose' | 'default') => Promise<void>;
  loadResumes: () => Promise<void>;
  changed: () => void;
  say: (text: string, bad?: boolean) => void;
  dismiss: () => void;
  /** Runs an action and shows its error, if any. */
  attempt: (action: () => Promise<unknown>) => Promise<boolean>;
}

const api = window.jobscout;
const RANK: Record<Status, number> = { new: 0, saved: 1, applied: 2, interviewing: 3, offer: 4, closed: 5 };
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let pageRequest = 0;

export const useStore = create<State>()((set, get) => ({
  view: 'search',
  settings: null,
  resumes: [],
  version: 0,
  filters: null,
  sort: 'score',
  descending: true,
  liveIds: [],
  page: null,
  searching: false,
  outcomes: [],
  selectedId: null,
  noteRequest: 0,
  toast: null,

  start: async () => {
    await get().attempt(async () => {
      const [settings, resumes] = await Promise.all([ask(api.settings.get()), ask(api.resumes.list())]);
      set({ settings, resumes, filters: queryFromProfile(settings.profile) });
      await get().loadPage();
    });
  },

  setView: (view) => set({ view, selectedId: null }),

  setFilters: (change) => {
    const { filters, liveIds } = get();
    if (!filters) return;
    const keepLive = change.keywords === undefined && change.locations === undefined;
    set({ filters: { ...filters, ...change }, liveIds: keepLive ? liveIds : [] });
    void get().loadPage();
  },

  setSort: (sort) => {
    const state = get();
    set({ sort, descending: sort === state.sort ? !state.descending : sort !== 'company' });
    void get().loadPage();
  },

  loadPage: async () => {
    const { filters: query, sort, descending, liveIds: includeIds } = get();
    if (!query) return;
    const request = ++pageRequest;
    await get().attempt(async () => {
      const page = await ask(api.jobs.list({ query, sort, descending, includeIds }));
      // A slower, older request must not replace a newer one.
      if (request === pageRequest) set({ page });
    });
  },

  search: async () => {
    const { filters, searching } = get();
    if (!filters || searching) return;
    set({ searching: true, outcomes: [] });
    await get().attempt(async () => {
      const run = await ask(api.search.run({ query: filters }));
      set({ outcomes: run.outcomes, liveIds: run.jobIds });
      get().changed();
    });
    set({ searching: false });
  },

  runSaved: async (id, query) => {
    if (get().searching) return;
    set({ searching: true, outcomes: [], filters: query, liveIds: [] });
    await get().attempt(async () => {
      const run = await ask(api.searches.run({ id }));
      set({ outcomes: run.outcomes, liveIds: run.jobIds });
    });
    set({ searching: false });
    get().changed();
  },

  select: (selectedId) => set({ selectedId }),

  step: (by) => {
    const { page, selectedId } = get();
    const jobs = page?.jobs ?? [];
    if (jobs.length === 0) return;
    const at = jobs.findIndex((j) => j.id === selectedId);
    const next = at === -1 ? 0 : Math.min(jobs.length - 1, Math.max(0, at + by));
    set({ selectedId: jobs[next]?.id ?? null });
  },

  /** Save and Mark applied only ever move a listing forward, so a stray key cannot undo progress. */
  advance: async (to) => {
    const id = get().selectedId;
    if (id === null) return;
    await get().attempt(async () => {
      const job = await ask(api.jobs.get({ id }));
      if (!job) return;
      if (RANK[job.status] >= RANK[to]) get().say(`Already ${STATUS_LABELS[job.status].toLowerCase()}.`);
      else {
        await get().setStatus(id, to);
        get().say(to === 'saved' ? `Saved ${job.title}.` : `Marked ${job.title} as applied.`);
      }
    });
  },

  setStatus: async (id, status) => {
    await get().attempt(async () => {
      await ask(api.jobs.setStatus({ id, status }));
      get().changed();
    });
  },

  requestNote: () => set((s) => ({ noteRequest: s.noteRequest + 1 })),

  saveSettings: async (change) => {
    const { settings } = get();
    if (!settings) return;
    await get().attempt(async () => {
      set({ settings: await ask(api.settings.save({ ...settings, ...change })) });
      if (change.profile) get().changed();
    });
  },

  chooseDailyFolder: async (which) => {
    await get().attempt(async () => {
      const { chooseFolder, useDefaultFolder } = api.daily;
      set({ settings: await ask(which === 'choose' ? chooseFolder() : useDefaultFolder()) });
    });
  },

  loadResumes: async () => {
    await get().attempt(async () => set({ resumes: await ask(api.resumes.list()) }));
    get().changed();
  },

  changed: () => {
    set((s) => ({ version: s.version + 1 }));
    void get().loadPage();
  },

  say: (text, bad = false) => {
    clearTimeout(toastTimer);
    set({ toast: { text, bad } });
    if (!bad) toastTimer = setTimeout(() => set({ toast: null }), 5000);
  },

  dismiss: () => set({ toast: null }),

  attempt: async (action) => {
    try {
      await action();
      return true;
    } catch (error) {
      get().say(error instanceof Error ? error.message : 'Something went wrong.', true);
      return false;
    }
  },
}));

export { api };
