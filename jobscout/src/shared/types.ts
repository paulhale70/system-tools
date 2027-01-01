import type { ScoredTerm } from './scoring';

export const STATUSES = ['new', 'saved', 'applied', 'interviewing', 'offer', 'closed'] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<Status, string> = {
  new: 'New',
  saved: 'Saved',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  closed: 'Rejected/Withdrawn',
};

export const REMOTE_TYPES = ['remote', 'hybrid', 'onsite', 'unknown'] as const;
export type RemoteType = (typeof REMOTE_TYPES)[number];
export const REMOTE_LABELS: Record<RemoteType, string> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
  unknown: 'Not stated',
};

export const LIVE_SOURCES = ['adzuna', 'usajobs'] as const;
export type LiveSourceId = (typeof LIVE_SOURCES)[number];
export type SourceId = LiveSourceId | 'manual' | 'sample';
export const SOURCE_LABELS: Record<SourceId, string> = {
  adzuna: 'Adzuna',
  usajobs: 'USAJobs',
  manual: 'Manual import',
  sample: 'Sample data',
};

/** A listing as a source returns it, before it is stored. */
export interface Job {
  source: SourceId;
  sourceJobId: string;
  title: string;
  company: string;
  location: string;
  remoteType: RemoteType;
  /** Yearly amounts. */
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  postedAt: string | null;
  url: string | null;
  description: string;
}

/** A row in the results table or on the board. */
export interface JobSummary {
  id: number;
  title: string;
  company: string;
  location: string;
  remoteType: RemoteType;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  postedAt: string | null;
  firstSeenAt: string;
  hasUrl: boolean;
  sources: SourceId[];
  status: Status;
  nextActionDate: string | null;
  score: number | null;
  noteCount: number;
}

export interface Note {
  id: number;
  jobId: number;
  body: string;
  createdAt: string;
}

export interface StatusEvent {
  status: Status;
  at: string;
}

export interface JobDetail extends JobSummary {
  description: string;
  url: string | null;
  lastSeenAt: string;
  notes: Note[];
  history: StatusEvent[];
  matched: ScoredTerm[];
  missing: ScoredTerm[];
  niceToHave: { term: string; found: boolean }[];
}

export interface JobPage {
  jobs: JobSummary[];
  total: number;
  /** Listings hidden by the profile's must-have and exclude terms. */
  hidden: number;
}

export interface Resume {
  id: number;
  name: string;
  text: string;
  isDefault: boolean;
}

export type SourceErrorKind =
  'not_configured' | 'auth' | 'rate_limit' | 'network' | 'timeout' | 'bad_response' | 'unknown';

export interface SourceOutcome {
  source: LiveSourceId;
  found: number;
  added: number;
  /** Listings that were already stored, or that this search returned twice. */
  duplicates: number;
  error: { kind: SourceErrorKind; message: string } | null;
}

export interface SearchRun {
  outcomes: SourceOutcome[];
  /** Every stored job this run returned, new or already known. */
  jobIds: number[];
  addedIds: number[];
}

/** What started a daily run: the app's own clock, the `daily` command, or the Run now button. */
export type DailyTrigger = 'schedule' | 'command' | 'manual';
export interface DailyProblem {
  /** Null when the problem is not one source's. */
  source: LiveSourceId | null;
  kind: SourceErrorKind | 'file' | 'setup';
  /** Names the source, so it can be shown alone. */
  message: string;
}
export interface DailyRun {
  id: number;
  /** The local date the run started, which names its file. */
  date: string;
  trigger: DailyTrigger;
  startedAt: string;
  endedAt: string | null;
  /** `partial`: at least one source failed and at least one gave results. */
  status: 'running' | 'ok' | 'partial' | 'failed';
  searches: number;
  found: number;
  added: number;
  duplicates: number;
  problems: DailyProblem[];
  file: string | null;
}
export interface DailyStatus {
  /** Newest first. */
  runs: DailyRun[];
  folder: string;
  time: string;
  /** Why no automatic run will happen while the app is open, if so. */
  blocked: 'off' | 'no_searches' | 'no_keys' | null;
}

export interface CountRow {
  label: string;
  count: number;
}

export interface DashboardData {
  totalJobs: number;
  newThisWeek: number;
  appliedThisWeek: number;
  interviewing: number;
  applicationsByWeek: CountRow[];
  funnel: CountRow[];
  topKeywords: CountRow[];
  sources: CountRow[];
  recentRuns: {
    at: string;
    name: string;
    source: string;
    found: number;
    added: number;
    error: string | null;
  }[];
}

export const SECRET_NAMES = ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY', 'USAJOBS_API_KEY', 'USAJOBS_EMAIL'] as const;
export type SecretName = (typeof SECRET_NAMES)[number];
/** Where a key comes from. The value itself never leaves the main process. */
export type SecretStatus = Record<SecretName, 'keychain' | 'env' | 'missing'>;

export interface AppInfo {
  version: string;
  secrets: SecretStatus;
  keychainAvailable: boolean;
  dataFolder: string;
}
