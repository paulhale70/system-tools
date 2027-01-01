import type { Database } from 'better-sqlite3';
import type { DailyRun, DailyTrigger } from '@shared/types';

type Row = Omit<DailyRun, 'problems'> & { problems: string };
const SELECT = `SELECT id, date, started_by AS "trigger", started_at AS startedAt, ended_at AS endedAt, status, searches,
  found, added, duplicates, problems, file FROM daily_runs`;
const toRun = (r: Row): DailyRun => ({ ...r, problems: JSON.parse(r.problems) });

/** The log of daily runs. */
export class DailyRunsRepo {
  constructor(private readonly db: Database) {}

  start(date: string, trigger: DailyTrigger, at: string): number {
    return Number(
      this.db
        .prepare(`INSERT INTO daily_runs (date, started_by, started_at, status) VALUES (?, ?, ?, 'running')`)
        .run(date, trigger, at).lastInsertRowid,
    );
  }

  /** Saved as the run goes, so that the listings still reach the day's file if the run is cut short. */
  addNewJobs(id: number, jobIds: number[]): void {
    const read = this.db.prepare('SELECT added_ids FROM daily_runs WHERE id = ?').pluck();
    const ids = JSON.parse(read.get(id) as string) as number[];
    this.db
      .prepare('UPDATE daily_runs SET added_ids = ? WHERE id = ?')
      .run(JSON.stringify([...ids, ...jobIds]), id);
  }

  finish(id: number, result: Omit<DailyRun, 'id' | 'date' | 'trigger' | 'startedAt'>): DailyRun {
    this.db
      .prepare(
        `UPDATE daily_runs SET ended_at = @endedAt, status = @status, searches = @searches, found = @found,
         added = @added, duplicates = @duplicates, problems = @problems, file = @file WHERE id = @id`,
      )
      .run({ ...result, problems: JSON.stringify(result.problems), id });
    return toRun(this.db.prepare(`${SELECT} WHERE id = ?`).get(id) as Row);
  }

  /** Newest first. */
  recent(limit: number): DailyRun[] {
    return (this.db.prepare(`${SELECT} ORDER BY id DESC LIMIT ?`).all(limit) as Row[]).map(toRun);
  }

  on(date: string): DailyRun[] {
    return (this.db.prepare(`${SELECT} WHERE date = ? ORDER BY id DESC`).all(date) as Row[]).map(toRun);
  }

  /** Every listing that any run on this date added. */
  newJobIds(date: string): number[] {
    const rows = this.db.prepare('SELECT added_ids FROM daily_runs WHERE date = ?').pluck().all(date);
    return [...new Set((rows as string[]).flatMap((json) => JSON.parse(json) as number[]))];
  }

  /** At startup nothing can be running, so a run still marked as running was cut short. */
  closeInterrupted(now = new Date().toISOString()): void {
    const problem = { source: null, kind: 'setup', message: 'JobScout was closed before the run finished.' };
    this.db
      .prepare(`UPDATE daily_runs SET status = 'failed', ended_at = ?, problems = ? WHERE status = 'running'`)
      .run(now, JSON.stringify([problem]));
  }
}
