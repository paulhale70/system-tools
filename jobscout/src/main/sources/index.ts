import type { SearchQuery } from '@shared/schemas';
import { SOURCE_LABELS, type LiveSourceId, type SearchRun, type SourceOutcome } from '@shared/types';
import type { Store } from '../db';
import { passesProfile } from '../db/jobs';
import { AdzunaSource } from './adzuna';
import { HttpClient, type Fetch } from './http';
import { SourceError, type GetSecret, type JobSource } from './types';
import { UsaJobsSource } from './usajobs';

/** Every live source. To add one, see docs/ADDING_A_SOURCE.md. */
export function createLiveSources(
  fetch: Fetch,
  secret: GetSecret,
  /** Other addresses, for tests against a local stand-in. */
  urls: Partial<Record<LiveSourceId, string | undefined>> = {},
): Record<LiveSourceId, JobSource> {
  return {
    // Adzuna's free plan allows 25 requests a minute and 250 a day.
    adzuna: new AdzunaSource(new HttpClient({ label: 'Adzuna', fetch, perMinute: 20 }), secret, urls.adzuna),
    usajobs: new UsaJobsSource(
      new HttpClient({ label: 'USAJobs', fetch, perMinute: 30 }),
      secret,
      urls.usajobs,
    ),
  };
}

/** Asks every chosen source at once and stores what they return. One source failing never affects another. */
export async function runSearch(
  store: Store,
  sources: Record<LiveSourceId, JobSource>,
  query: SearchQuery,
  searchId: number | null = null,
): Promise<SearchRun> {
  const run: SearchRun = { outcomes: [], jobIds: [], addedIds: [] };
  // Unpaid, commission-only and similar listings are not stored at all.
  const wanted = { ...store.settings.get().profile, mustHave: [] };

  run.outcomes = await Promise.all(
    [...new Set(query.sources)].map(async (id): Promise<SourceOutcome> => {
      let error: SourceOutcome['error'] = null;
      let jobs;
      try {
        jobs = await sources[id].search(query);
      } catch (e) {
        if (e instanceof SourceError) {
          error = { kind: e.kind, message: e.message };
          jobs = e.partial;
        } else {
          console.error(`Unexpected failure in ${id}:`, e instanceof Error ? e.name : 'unknown');
          return failed(id, `${SOURCE_LABELS[id]} search failed unexpectedly.`);
        }
      }
      try {
        const results = store.addJobs(jobs.filter((j) => passesProfile(j, wanted)));
        const added = results.filter((r) => r.added).map((r) => r.id);
        run.jobIds.push(...results.map((r) => r.id));
        run.addedIds.push(...added);
        const duplicates = results.length - added.length;
        return { source: id, found: jobs.length, added: added.length, duplicates, error };
      } catch (e) {
        console.error(`Could not store listings from ${id}:`, e);
        return failed(id, `Could not save the listings from ${SOURCE_LABELS[id]}.`);
      }
    }),
  );
  run.jobIds = [...new Set(run.jobIds)];
  run.addedIds = [...new Set(run.addedIds)];
  store.searches.recordRun(searchId, run.outcomes);
  return run;
}

const failed = (source: LiveSourceId, message: string): SourceOutcome => ({
  source,
  found: 0,
  added: 0,
  duplicates: 0,
  error: { kind: 'unknown', message },
});
