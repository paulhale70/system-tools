import { DEFAULT_SETTINGS, type ListJobs, type SearchQuery } from '@shared/schemas';
import type { Job } from '@shared/types';

let nextId = 0;
export const job = (over: Partial<Job> = {}): Job => ({
  source: 'adzuna',
  sourceJobId: String(++nextId),
  title: `QA Engineer ${nextId}`,
  company: 'Acme Inc.',
  location: 'Seattle, WA',
  remoteType: 'unknown',
  salaryMin: null,
  salaryMax: null,
  currency: null,
  postedAt: null,
  url: null,
  description: 'Test things',
  ...over,
});

export const query = (over: Partial<SearchQuery> = {}): SearchQuery => ({
  keywords: [],
  locations: [],
  remoteTypes: [],
  postedWithinDays: null,
  salaryMin: null,
  salaryMax: null,
  includeUnknownSalary: true,
  sources: ['adzuna', 'usajobs'],
  ...over,
});

export const listing = (q: Partial<SearchQuery> = {}, over: Partial<ListJobs> = {}): ListJobs => ({
  query: query(q),
  sort: 'score',
  descending: true,
  includeIds: [],
  ...over,
});

export const noProfile = { ...DEFAULT_SETTINGS.profile, exclude: [], mustHave: [] };
