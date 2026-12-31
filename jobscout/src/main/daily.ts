import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SavedSearch } from '@shared/schemas';
import {
  type DailyProblem,
  type DailyRun,
  type DailyStatus,
  type DailyTrigger,
  type SearchRun,
  type SourceOutcome,
} from '@shared/types';
import { localDay, todayAt } from './dates';
import type { Store } from './db';
import { dailyCsv } from './transfer';

const RETRY_FAILED_AFTER = 3_600_000;
const RUNS_SHOWN = 8;

interface Options {
  store: Store;
  search: (search: SavedSearch) => Promise<SearchRun>;
  defaultFolder: string;
  hasKeys: () => boolean;
  onStart?: () => void;
  onFinish?: (run: DailyRun, addedIds: number[]) => void;
  now?: () => Date;
}

/** The daily run. The app's clock, the Run now button and the `daily` command all go through here. */
export class DailyRunner {
  private current: Promise<DailyRun> | null = null;
  private readonly now: () => Date;

  constructor(private readonly o: Options) {
    this.now = o.now ?? (() => new Date());
  }

  folder(): string {
    return this.o.store.settings.get().dailyFolder ?? this.o.defaultFolder;
  }

  status(): DailyStatus {
    const { dailyRun, dailyTime: time } = this.o.store.settings.get();
    const blocked = !dailyRun
      ? 'off'
      : this.searches().length === 0
        ? 'no_searches'
        : !this.o.hasKeys()
          ? 'no_keys'
          : null;
    return { runs: this.o.store.dailyRuns.recent(RUNS_SHOWN), folder: this.folder(), time, blocked };
  }

  /** Two runs never overlap: asking for one during another waits for that one. */
  run(trigger: DailyTrigger): Promise<DailyRun> {
    return (this.current ??= this.execute(trigger).finally(() => (this.current = null)));
  }

  /** For the app's clock. A run that was missed, because the app was closed, happens as soon as it is open. */
  async runIfDue(): Promise<void> {
    if (this.current) await this.current;
    if (this.status().blocked) return;
    const now = this.now();
    if (now < todayAt(this.o.store.settings.get().dailyTime, now) || this.finishedToday()) return;
    const last = this.o.store.dailyRuns.on(localDay(now))[0];
    // A run that got nothing at all, such as one just after waking with no network, is tried again.
    if (last && now.getTime() - Date.parse(last.startedAt) < RETRY_FAILED_AFTER) return;
    await this.run('schedule');
  }

  /** Today's run, if it has succeeded. One started by hand before the set time does not replace it. */
  finishedToday(): DailyRun | null {
    const now = this.now();
    const due = todayAt(this.o.store.settings.get().dailyTime, now).toISOString();
    return (
      this.o.store.dailyRuns
        .on(localDay(now))
        .find(
          (r) =>
            (r.status === 'ok' || r.status === 'partial') && (r.trigger !== 'manual' || r.startedAt >= due),
        ) ?? null
    );
  }

  private searches(): SavedSearch[] {
    return this.o.store.searches.list().filter((s) => s.enabled);
  }

  private async execute(trigger: DailyTrigger): Promise<DailyRun> {
    const { store } = this.o;
    const started = this.now();
    const date = localDay(started);
    const id = store.dailyRuns.start(date, trigger, started.toISOString());
    this.o.onStart?.();

    const searches = this.searches();
    const outcomes: SourceOutcome[] = [];
    const addedIds: number[] = [];
    const problems: DailyProblem[] = [];
    for (const search of searches) {
      try {
        const run = await this.o.search(search);
        outcomes.push(...run.outcomes);
        addedIds.push(...run.addedIds);
        store.dailyRuns.addNewJobs(id, run.addedIds);
      } catch (error) {
        console.error(`Daily run, ${search.name}:`, error);
        problems.push({ source: null, kind: 'unknown', message: `The search ${search.name} failed.` });
      }
    }
    if (searches.length === 0)
      problems.push({
        source: null,
        kind: 'setup',
        message: 'No saved search is turned on for the daily run.',
      });
    else if (outcomes.length === 0 && problems.length === 0)
      problems.push({ source: null, kind: 'setup', message: 'Your saved searches have no online source.' });
    // Several searches usually meet the same problem, which is worth saying once.
    for (const { source, error } of outcomes)
      if (error && !problems.some((p) => p.source === source && p.message === error.message))
        problems.push({ source, ...error });

    let file: string | null = join(this.folder(), `jobscout-daily-${date}.csv`);
    try {
      this.write(file, date);
    } catch (error) {
      console.error('Daily run, writing the file:', error);
      problems.push({ source: null, kind: 'file', message: `Could not write ${file}. ${reason(error)}` });
      file = null;
    }

    const worked = outcomes.some((o) => !o.error || o.found > 0);
    // A source you never set up is noted, but it is not a failure.
    const troubled = problems.some((p) => p.kind !== 'not_configured');
    const sum = (key: 'found' | 'added' | 'duplicates') => outcomes.reduce((n, o) => n + o[key], 0);
    const run = store.dailyRuns.finish(id, {
      endedAt: this.now().toISOString(),
      status: !worked || file === null ? 'failed' : troubled ? 'partial' : 'ok',
      searches: searches.length,
      found: sum('found'),
      added: sum('added'),
      duplicates: sum('duplicates'),
      problems,
      file,
    });
    this.o.onFinish?.(run, addedIds);
    return run;
  }

  /** A second run on one day rewrites the day's file with the new listings of both, so none are lost. */
  private write(file: string, date: string): void {
    const { store } = this.o;
    const jobs = store.dailyRuns
      .newJobIds(date)
      .map((id) => store.jobs.get(id))
      .filter((j) => j !== null);
    mkdirSync(this.folder(), { recursive: true });
    // Renaming a finished file into place means a crash or a full disk cannot leave half of one.
    const temp = `${file}.tmp`;
    try {
      writeFileSync(temp, dailyCsv(jobs), 'utf8');
      renameSync(temp, file);
    } finally {
      rmSync(temp, { force: true });
    }
  }
}

function reason(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code ?? '';
  return ['EBUSY', 'EPERM', 'EACCES'].includes(code)
    ? 'If it is open in Excel, close it, then run again. Otherwise check that you may write to that folder.'
    : `Check the folder in Settings (${code || 'unknown error'}).`;
}

/** What the `daily` command prints. */
export function describeRun(run: DailyRun): string {
  const headline = {
    ok: 'Daily run finished.',
    partial: 'Daily run finished, but a source failed.',
    failed: 'Daily run failed.',
    running: 'Daily run in progress.',
  }[run.status];
  return [
    headline,
    `Found ${run.found}, new ${run.added}, duplicates ${run.duplicates}.`,
    ...(run.file ? [`File: ${run.file}`] : []),
    ...run.problems.map((p) => p.message),
  ].join('\n');
}
