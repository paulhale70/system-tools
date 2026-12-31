import { z } from 'zod';
import { detectRemoteType, isRemotePlace, placeForApi, stateCode } from '@shared/places';
import type { SearchQuery } from '@shared/schemas';
import { htmlToText } from '@shared/text';
import type { Job } from '@shared/types';
import type { HttpClient } from './http';
import { runCalls } from './plan';
import { SourceError, type GetSecret, type JobSource } from './types';

const itemSchema = z.object({
  id: z.coerce.string(),
  title: z.string(),
  description: z.string().default(''),
  redirect_url: z.string().optional(),
  created: z.string().optional(),
  salary_min: z.number().optional(),
  salary_max: z.number().optional(),
  salary_is_predicted: z.coerce.string().optional(),
  company: z.object({ display_name: z.string().optional() }).optional(),
  location: z
    .object({ display_name: z.string().optional(), area: z.array(z.string()).optional() })
    .optional(),
});
const responseSchema = z.object({ results: z.array(z.unknown()) });

/** https://developer.adzuna.com/docs/search. Descriptions are cut to about 500 characters by Adzuna. */
export class AdzunaSource implements JobSource {
  readonly id = 'adzuna';

  constructor(
    private readonly http: HttpClient,
    private readonly secret: GetSecret,
    private readonly baseUrl = 'https://api.adzuna.com',
  ) {}

  async search(query: SearchQuery): Promise<Job[]> {
    const appId = this.secret('ADZUNA_APP_ID');
    const appKey = this.secret('ADZUNA_APP_KEY');
    if (!appId || !appKey)
      throw new SourceError('not_configured', 'Adzuna needs an app ID and key. Add them in Settings.');

    return runCalls(query, async ({ keyword, place }) => {
      const remote = place !== null && isRemotePlace(place);
      const params = new URLSearchParams({
        app_id: appId,
        app_key: appKey,
        results_per_page: '50',
        sort_by: 'date',
      });
      // Adzuna has no remote filter: ask for the word, then keep listings that really say so.
      const what = [keyword, remote ? 'remote' : null].filter(Boolean).join(' ');
      if (what) params.set('what', what);
      if (place !== null && !remote) {
        params.set('where', placeForApi(place));
        params.set('distance', /\b(metro|greater)/i.test(place) ? '60' : '25');
      }
      if (query.postedWithinDays !== null) params.set('max_days_old', String(query.postedWithinDays));
      if (query.salaryMin !== null) params.set('salary_min', String(query.salaryMin));
      if (query.salaryMax !== null) params.set('salary_max', String(query.salaryMax));
      if ((query.salaryMin !== null || query.salaryMax !== null) && query.includeUnknownSalary)
        params.set('salary_include_unknown', '1');

      const data = responseSchema.safeParse(
        await this.http.getJson(`${this.baseUrl}/v1/api/jobs/us/search/1?${params}`),
      );
      if (!data.success) throw new SourceError('bad_response', "Adzuna sent an answer JobScout can't read.");
      const jobs = data.data.results.map(toJob).filter((j) => j !== null);
      return remote ? jobs.filter((j) => j.remoteType === 'remote') : jobs;
    });
  }
}

function toJob(raw: unknown): Job | null {
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const r = parsed.data;
  const title = htmlToText(r.title);
  const description = htmlToText(r.description);
  const location = locationName(r.location);
  // Adzuna fills missing salaries with its own estimate. An estimate shown as a salary would mislead.
  const stated = r.salary_is_predicted !== '1' && (r.salary_min ?? r.salary_max) !== undefined;
  return {
    source: 'adzuna',
    sourceJobId: r.id,
    title,
    company: r.company?.display_name?.trim() || 'Unknown company',
    location,
    remoteType: detectRemoteType({ title, location, description }),
    salaryMin: stated && r.salary_min !== undefined ? Math.round(r.salary_min) : null,
    salaryMax: stated && r.salary_max !== undefined ? Math.round(r.salary_max) : null,
    currency: stated ? 'USD' : null,
    postedAt: toIso(r.created),
    url: webUrl(r.redirect_url),
    description,
  };
}

/** `area` runs from country to town: ["US", "Washington", "King County", "Seattle"] becomes "Seattle, WA". */
function locationName(location?: { display_name?: string | undefined; area?: string[] | undefined }): string {
  const area = location?.area ?? [];
  const state = area[1] && stateCode(area[1]);
  const town = area.length > 2 ? area.at(-1) : undefined;
  if (state && town) return `${town}, ${state}`;
  return location?.display_name ?? '';
}

export function toIso(date: string | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function webUrl(url: string | undefined): string | null {
  return url && /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null;
}
