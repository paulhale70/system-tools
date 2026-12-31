import type { SavedSearch } from '@shared/schemas';
import type { JobSummary } from '@shared/types';
import type { Store } from './db';
import { passesProfile } from './db/jobs';

const HOUR = 3_600_000;
const CHECK_EVERY = 60_000;

/** Runs saved searches every N hours while the app is open, if that is turned on. */
export class Scheduler {
  private timer: NodeJS.Timeout | undefined;
  private busy = false;

  constructor(
    private readonly store: Store,
    /** Records the run time itself, so a search that fails waits its turn like any other. */
    private readonly run: (search: SavedSearch) => Promise<unknown>,
    private readonly canRun: () => boolean,
    private readonly now: () => number = Date.now,
  ) {}

  start(): void {
    this.timer = setInterval(() => void this.tick(), CHECK_EVERY);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const { autoRun, autoRunHours } = this.store.settings.get();
      if (!autoRun || !this.canRun()) return;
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
