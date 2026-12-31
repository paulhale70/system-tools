import type { Database } from 'better-sqlite3';
import { SCORING_VERSION } from '@shared/scoring';
import type { Job } from '@shared/types';
import { DailyRunsRepo } from './daily';
import { dashboard } from './dashboard';
import { JobsRepo, type UpsertResult } from './jobs';
import { openDatabase } from './open';
import { ResumesRepo } from './resumes';
import { SearchesRepo } from './searches';
import { SettingsRepo } from './settings';

/** Everything the rest of the main process needs from the database. */
export class Store {
  readonly db: Database;
  readonly jobs: JobsRepo;
  readonly resumes: ResumesRepo;
  readonly searches: SearchesRepo;
  readonly settings: SettingsRepo;
  readonly dailyRuns: DailyRunsRepo;

  constructor(file: string) {
    this.db = openDatabase(file);
    this.jobs = new JobsRepo(this.db);
    this.resumes = new ResumesRepo(this.db);
    this.searches = new SearchesRepo(this.db);
    this.settings = new SettingsRepo(this.db);
    this.dailyRuns = new DailyRunsRepo(this.db);
    if (this.settings.scoringVersionChanged(SCORING_VERSION)) this.resumes.clearScores();
    this.resumes.scoreMissing();
  }

  /** Stores listings and scores them, all or nothing. */
  addJobs(jobs: Job[]): UpsertResult[] {
    return this.db.transaction(() => {
      const results = jobs.map((job) => this.jobs.upsert(job));
      this.resumes.rescore([...new Set(results.map((r) => r.id))]);
      return results;
    })();
  }

  dashboard() {
    return dashboard(this.db);
  }

  close(): void {
    this.db.close();
  }
}
