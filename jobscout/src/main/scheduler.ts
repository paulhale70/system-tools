import type { SavedSearch } from '@shared/schemas';
import type { JobSummary } from '@shared/types';
import type { Store } from './db';
import { passesProfile } from './db/jobs';

const HOUR = 3_600_000;
const CHECK_EVERY = 60_000;

/** While the app is open: the daily run, then saved searches every N hours if that is turned on. */
export class Scheduler {
  private timer: NodeJS.Timeout | undefined;
  private busy = false;

  constructor(
    private readonly store: Store,
    /** Records the run time itself, so a search that fails waits its turn like any other. */
    private readonly run: (search: SavedSearch) => Promise<unknown>,
    private readonly canRun: () => boolean,
    /** Goes first: listings another search has already stored are no longer new to the daily file. */
    private readonly runDailyIfDue: () => Promise<unknown>,
    private readonly now: () => number = Date.now,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), CHECK_EVERY);
    void this.tick();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!this.canRun()) return;
      await this.runDailyIfDue();
      const { autoRun, autoRunHours } = this.store.settings.get();
      if (!autoRun) return;
      const due = this.store.searches
        .list()
        .filter((s) => s.lastRunAt === null || this.now() - Date.parse(s.lastRunAt) >= autoRunHours * HOUR);
      for (const search of due) await this.run(search);
    } catch (error) {
      console.error('Scheduled search failed:', error instanceof Error ? error.message : error);
    } finally {
      this.busy = false;
    }
  }
}

/** New listings good enough to interrupt the user for, best first. */
export function worthNotifying(store: Store, addedIds: number[]): JobSummary[] {
  const { notifyThreshold, profile } = store.settings.get();
  return addedIds
    .map((id) => store.jobs.get(id))
    .filter((j) => j !== null)
    .filter((j) => j.score !== null && j.score >= notifyThreshold && passesProfile(j, profile))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}
