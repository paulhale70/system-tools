import type { SearchQuery } from '@shared/schemas';
import type { Job } from '@shared/types';
import { SourceError } from './types';

export interface Call {
  keyword: string | null;
  place: string | null;
}

/** Neither API can search several phrases in several places at once, so each pair is its own request. */
const MAX_CALLS = 25;

/**
 * Runs one request per keyword and place. Stops at the first failure and hands back what it had, because
 * the reasons a request fails after retries (limit, key, connection) apply to the next one too.
 */
export async function runCalls(query: SearchQuery, run: (call: Call) => Promise<Job[]>): Promise<Job[]> {
  const keywords = query.keywords.length > 0 ? query.keywords : [null];
  const places = query.locations.length > 0 ? query.locations : [null];
  const calls = keywords.flatMap((keyword) => places.map((place) => ({ keyword, place })));
  const found = new Map<string, Job>();
  for (const call of calls.slice(0, MAX_CALLS)) {
    try {
      for (const job of await run(call)) found.set(job.sourceJobId, job);
    } catch (error) {
      if (error instanceof SourceError) throw new SourceError(error.kind, error.message, [...found.values()]);
      throw error;
    }
  }
  if (calls.length > MAX_CALLS)
    throw new SourceError(
      'rate_limit',
      `Searched the first ${MAX_CALLS} of ${calls.length} keyword and location pairs. Use fewer of them to search all.`,
      [...found.values()],
    );
  return [...found.values()];
}
