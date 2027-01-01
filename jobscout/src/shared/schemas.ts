import { z } from 'zod';
import { LIVE_SOURCES, REMOTE_TYPES, SECRET_NAMES, STATUSES } from './types';

const id = z.number().int().positive();
const term = z.string().trim().min(1).max(100);
const terms = z.array(term).max(50);
const money = z.number().int().min(0).max(10_000_000).nullable();
/** A calendar date in the user's own time zone. */
export const localDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, 'Not a real date');

export const searchQuerySchema = z.object({
  keywords: terms,
  locations: terms,
  remoteTypes: z.array(z.enum(REMOTE_TYPES)).max(REMOTE_TYPES.length),
  postedWithinDays: z.number().int().min(1).max(365).nullable(),
  salaryMin: money,
  salaryMax: money,
  includeUnknownSalary: z.boolean(),
  sources: z.array(z.enum(LIVE_SOURCES)),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const profileSchema = z.object({
  keywords: terms,
  locations: terms,
  mustHave: terms,
  niceToHave: terms,
  exclude: terms,
});
export type SearchProfile = z.infer<typeof profileSchema>;

export const settingsSchema = z.object({
  profile: profileSchema,
  theme: z.enum(['light', 'dark', 'system']),
  /** Single-key shortcuts can get in the way of speech input, so they can be turned off. */
  shortcuts: z.boolean(),
  autoRun: z.boolean(),
  autoRunHours: z.number().int().min(1).max(168),
  notifyThreshold: z.number().int().min(0).max(100),
  dailyRun: z.boolean(),
  /** Local time, 24-hour. */
  dailyTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time such as 07:00'),
  /** Null means the default folder. Only the folder dialog changes it; `settings.save` ignores it. */
  dailyFolder: z.string().min(1).max(4096).nullable(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  profile: {
    keywords: [
      'QA engineer',
      'test engineer',
      'validation engineer',
      'data annotation',
      'AI data specialist',
    ],
    locations: ['Seattle, WA metro area', 'Remote (US)'],
    mustHave: [],
    niceToHave: ['automation', 'Python', 'hardware', 'test plan'],
    exclude: ['commission only', 'unpaid'],
  },
  theme: 'system',
  shortcuts: true,
  autoRun: false,
  autoRunHours: 6,
  notifyThreshold: 70,
  dailyRun: true,
  dailyTime: '07:00',
  dailyFolder: null,
};

export const queryFromProfile = (p: SearchProfile): SearchQuery => ({
  keywords: p.keywords,
  locations: p.locations,
  remoteTypes: [],
  postedWithinDays: null,
  salaryMin: null,
  salaryMax: null,
  includeUnknownSalary: true,
  sources: [...LIVE_SOURCES],
});

export const SORT_KEYS = ['score', 'date', 'salary', 'company'] as const;
export const listJobsSchema = z.object({
  query: searchQuerySchema,
  sort: z.enum(SORT_KEYS),
  descending: z.boolean(),
  /** Results of the last live search: the source already matched their keywords and place. */
  includeIds: z.array(id).max(5000),
});
export type ListJobs = z.infer<typeof listJobsSchema>;
export type SortKey = (typeof SORT_KEYS)[number];

export const manualJobSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(300),
  company: z.string().trim().min(1, 'Enter a company').max(300),
  location: z.string().trim().max(300),
  remoteType: z.enum(REMOTE_TYPES),
  salaryMin: money,
  salaryMax: money,
  url: z.union([
    z.literal(''),
    z.url({ protocol: /^https?$/, error: 'Enter a web address starting with https://' }),
  ]),
  description: z.string().max(200_000),
});
export type ManualJob = z.infer<typeof manualJobSchema>;

export const savedSearchSchema = z.object({
  id,
  name: z.string(),
  query: searchQuerySchema,
  createdAt: z.string(),
  lastRunAt: z.string().nullable(),
  /** Included in the daily run. */
  enabled: z.boolean(),
});
export type SavedSearch = z.infer<typeof savedSearchSchema>;

const nameField = z.string().trim().min(1, 'Enter a name').max(120);

/** Input schema for every request the interface can make. The main process rejects anything else. */
export const requestSchemas = {
  'jobs.list': listJobsSchema,
  'jobs.board': z.undefined(),
  'jobs.get': z.object({ id }),
  'jobs.setStatus': z.object({ id, status: z.enum(STATUSES) }),
  'jobs.setNextAction': z.object({ id, date: localDate.nullable() }),
  'jobs.addNote': z.object({ id, body: z.string().trim().min(1).max(20_000) }),
  'jobs.deleteNote': z.object({ noteId: id }),
  'jobs.openUrl': z.object({ id }),
  'jobs.importText': manualJobSchema,
  'jobs.importCsv': z.object({ csv: z.string().min(1).max(20_000_000) }),
  'search.run': z.object({ query: searchQuerySchema }),
  'searches.list': z.undefined(),
  'searches.save': z.object({ name: nameField, query: searchQuerySchema }),
  'searches.delete': z.object({ id }),
  'searches.run': z.object({ id }),
  'searches.setEnabled': z.object({ id, enabled: z.boolean() }),
  'resumes.list': z.undefined(),
  'resumes.save': z.object({
    id: id.nullable(),
    name: nameField,
    text: z.string().trim().min(1).max(500_000),
  }),
  'resumes.setDefault': z.object({ id }),
  'resumes.delete': z.object({ id }),
  'dashboard.get': z.undefined(),
  'daily.status': z.undefined(),
  'daily.run': z.undefined(),
  'daily.openFolder': z.undefined(),
  'daily.chooseFolder': z.undefined(),
  'daily.useDefaultFolder': z.undefined(),
  'settings.get': z.undefined(),
  'settings.save': settingsSchema,
  'secrets.set': z.object({ name: z.enum(SECRET_NAMES), value: z.string().trim().min(1).max(500) }),
  'secrets.clear': z.object({ name: z.enum(SECRET_NAMES) }),
  'secrets.importEnv': z.undefined(),
  'app.info': z.undefined(),
  'data.loadSample': z.undefined(),
  'data.removeSample': z.undefined(),
  'data.exportCsv': z.undefined(),
  'data.exportJson': z.undefined(),
  'data.importJson': z.undefined(),
  'data.backup': z.undefined(),
} as const;
export type Method = keyof typeof requestSchemas;
export type Input<M extends Method> = z.infer<(typeof requestSchemas)[M]>;
