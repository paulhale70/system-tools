import { z } from 'zod';
import { detectRemoteType, isRemotePlace, placeForApi } from '@shared/places';
import type { SearchQuery } from '@shared/schemas';
import { htmlToText } from '@shared/text';
import type { Job } from '@shared/types';
import { toIso, webUrl } from './adzuna';
import type { HttpClient } from './http';
import { runCalls } from './plan';
import { SourceError, type GetSecret, type JobSource } from './types';

const textOrList = z.union([z.string(), z.array(z.string())]).optional();
const itemSchema = z.object({
  MatchedObjectId: z.coerce.string(),
  MatchedObjectDescriptor: z.object({
    PositionTitle: z.string(),
    PositionURI: z.string().optional(),
    PositionLocationDisplay: z.string().optional(),
    PositionLocation: z.array(z.object({ LocationName: z.string().optional() })).optional(),
    OrganizationName: z.string().optional(),
    PositionRemuneration: z
      .array(
        z.object({
          MinimumRange: z.coerce.number().optional(),
          MaximumRange: z.coerce.number().optional(),
          RateIntervalCode: z.string().optional(),
        }),
      )
      .optional(),
    PublicationStartDate: z.string().optional(),
    QualificationSummary: z.string().optional(),
    UserArea: z
      .object({
        Details: z
          .object({
            JobSummary: z.string().optional(),
            MajorDuties: textOrList,
            RemoteIndicator: z.boolean().optional(),
          })
          .optional(),
      })
      .optional(),
  }),
});
const responseSchema = z.object({ SearchResult: z.object({ SearchResultItems: z.array(z.unknown()) }) });

/** Hours in a federal work year, for listings that give an hourly rate. */
const WORK_YEAR_HOURS = 2087;

/** https://developer.usajobs.gov/api-reference/get-api-search */
export class UsaJobsSource implements JobSource {
  readonly id = 'usajobs';

  constructor(
    private readonly http: HttpClient,
    private readonly secret: GetSecret,
    private readonly baseUrl = 'https://data.usajobs.gov',
  ) {}

  async search(query: SearchQuery): Promise<Job[]> {
    const key = this.secret('USAJOBS_API_KEY');
    const email = this.secret('USAJOBS_EMAIL');
    if (!key || !email)
      throw new SourceError(
        'not_configured',
        'USAJobs needs an API key and the email it was issued to. Add them in Settings.',
      );

    return runCalls(query, async ({ keyword, place }) => {
      const params = new URLSearchParams({ ResultsPerPage: '100', Fields: 'Full' });
      if (keyword) params.set('Keyword', keyword);
      if (place !== null) {
        if (isRemotePlace(place)) params.set('RemoteIndicator', 'True');
        else {
          params.set('LocationName', placeForApi(place));
          params.set('Radius', /\b(metro|greater)/i.test(place) ? '40' : '15');
        }
      }
      if (query.postedWithinDays !== null)
        params.set('DatePosted', String(Math.min(60, query.postedWithinDays)));
      if (query.salaryMin !== null) params.set('RemunerationMinimumAmount', String(query.salaryMin));
      if (query.salaryMax !== null) params.set('RemunerationMaximumAmount', String(query.salaryMax));

      // USAJobs requires the registered email as the User-Agent.
      const headers = { 'User-Agent': email, 'Authorization-Key': key };
      const data = responseSchema.safeParse(
        await this.http.getJson(`${this.baseUrl}/api/search?${params}`, headers),
      );
      if (!data.success) throw new SourceError('bad_response', "USAJobs sent an answer JobScout can't read.");
      return data.data.SearchResult.SearchResultItems.map(toJob).filter((j) => j !== null);
    });
  }
}

function toJob(raw: unknown): Job | null {
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const d = parsed.data.MatchedObjectDescriptor;
  const details = d.UserArea?.Details;
  const duties = details?.MajorDuties;
  const description = [
    details?.JobSummary,
    ...(Array.isArray(duties) ? duties : [duties]),
    d.QualificationSummary && `Qualifications: ${d.QualificationSummary}`,
  ]
    .filter((s): s is string => !!s)
    .map(htmlToText)
    .join('\n\n');
  const places = (d.PositionLocation ?? []).map((l) => l.LocationName).filter((n): n is string => !!n);
  const display = d.PositionLocationDisplay ?? '';
  const location = /multiple/i.test(display) && places.length > 0 ? places.slice(0, 5).join('; ') : display;
  const title = htmlToText(d.PositionTitle);
  const salary = yearly(d.PositionRemuneration?.[0]);
  return {
    source: 'usajobs',
    sourceJobId: parsed.data.MatchedObjectId,
    title,
    company: d.OrganizationName?.trim() || 'US federal government',
    location,
    remoteType: details?.RemoteIndicator ? 'remote' : detectRemoteType({ title, location, description }),
    ...salary,
    currency: salary.salaryMin === null && salary.salaryMax === null ? null : 'USD',
    postedAt: toIso(d.PublicationStartDate),
    url: webUrl(d.PositionURI),
    description,
  };
}

function yearly(pay?: {
  MinimumRange?: number | undefined;
  MaximumRange?: number | undefined;
  RateIntervalCode?: string | undefined;
}): { salaryMin: number | null; salaryMax: number | null } {
  const code = pay?.RateIntervalCode?.toLowerCase() ?? '';
  const factor = /^(pa|per year)$/.test(code) ? 1 : /^(ph|per hour)$/.test(code) ? WORK_YEAR_HOURS : null;
  const amount = (n?: number) =>
    factor !== null && n !== undefined && n > 0 ? Math.round(n * factor) : null;
  return { salaryMin: amount(pay?.MinimumRange), salaryMax: amount(pay?.MaximumRange) };
}
