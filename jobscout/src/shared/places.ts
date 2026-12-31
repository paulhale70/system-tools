import type { RemoteType } from './types';

const STATES: Record<string, string> = Object.fromEntries(
  `Alabama:AL,Alaska:AK,Arizona:AZ,Arkansas:AR,California:CA,Colorado:CO,Connecticut:CT,Delaware:DE,District of Columbia:DC,Florida:FL,Georgia:GA,Hawaii:HI,Idaho:ID,Illinois:IL,Indiana:IN,Iowa:IA,Kansas:KS,Kentucky:KY,Louisiana:LA,Maine:ME,Maryland:MD,Massachusetts:MA,Michigan:MI,Minnesota:MN,Mississippi:MS,Missouri:MO,Montana:MT,Nebraska:NE,Nevada:NV,New Hampshire:NH,New Jersey:NJ,New Mexico:NM,New York:NY,North Carolina:NC,North Dakota:ND,Ohio:OH,Oklahoma:OK,Oregon:OR,Pennsylvania:PA,Rhode Island:RI,South Carolina:SC,South Dakota:SD,Tennessee:TN,Texas:TX,Utah:UT,Vermont:VT,Virginia:VA,Washington:WA,West Virginia:WV,Wisconsin:WI,Wyoming:WY`
    .split(',')
    .map((pair) => {
      const [name, code] = pair.split(':') as [string, string];
      return [name.toLowerCase(), code.toLowerCase()];
    }),
);

export const stateCode = (name: string): string | undefined => STATES[name.toLowerCase()]?.toUpperCase();

/** Places that count as part of a metro area when a filter names its main city plus "metro". */
const METROS: Record<string, string[]> = {
  seattle:
    `seattle bellevue redmond kirkland renton everett tacoma bothell issaquah kent auburn lynnwood woodinville
    tukwila shoreline burien edmonds sammamish puyallup lakewood mukilteo snoqualmie seatac marysville
    federal|way mercer|island des|moines mill|creek mountlake|terrace maple|valley king|county snohomish|county pierce|county`
      .split(/\s+/)
      .map((s) => s.replace('|', ' ')),
};

const clean = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const isRemotePlace = (place: string): boolean => /\bremote\b|\banywhere\b/i.test(place);

/** "Seattle, WA metro area" -> "Seattle, WA": the form a job API understands. */
export const placeForApi = (place: string): string =>
  place.replace(/\b(greater|metro(politan)?|area)\b/gi, '').trim();

/** Does a listing's location satisfy one location filter? */
export function matchesPlace(job: { location: string; remoteType: RemoteType }, wanted: string): boolean {
  if (isRemotePlace(wanted)) return job.remoteType === 'remote';
  const where = ` ${clean(job.location)} `;
  const parts = placeForApi(wanted).split(',').map(clean).filter(Boolean);
  const city = parts[0];
  if (!city) return true;
  const state = parts[1] && (stateCode(parts[1])?.toLowerCase() ?? parts[1]);
  const jobState = clean(normalizeLocation(job.location)).split(' ').at(-1);
  // Auburn, WA and Auburn, AL are different places, but many listings give no state.
  const isCode = (s?: string) => !!s && Object.values(STATES).includes(s);
  if (state && isCode(state) && isCode(jobState) && jobState !== state) return false;
  const metro = /\b(metro|greater)/i.test(wanted) ? METROS[city] : undefined;
  return (metro ?? [city]).some((name) => where.includes(` ${name} `));
}

/** One spelling per place: "Seattle, King County, Washington, US" and "Seattle, WA" both give "seattle wa". */
export function normalizeLocation(location: string): string {
  const parts = location
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;/]/)
    .map(clean)
    .map((p) => p.replace(/\s+\d{5}(\s\d{4})?$/, ''))
    .filter((p) => p && !/ county$/.test(p) && !/^(us|usa|united states|united states of america)$/.test(p));
  return parts.map((p, i) => (i > 0 ? (STATES[p] ?? p) : p)).join(' ');
}

const normalizeCompany = (company: string): string =>
  clean(company.replace(/[.']/g, ''))
    .replace(/\b(incorporated|inc|llc|ltd|limited|corporation|corp|company|co|plc|lp)$/, '')
    .trim();

/** Two listings with the same key are the same job, whichever source they came from. */
export function dedupeKey(job: {
  company: string;
  title: string;
  location: string;
  remoteType: RemoteType;
}): string {
  const place = normalizeLocation(job.location);
  const anywhere = isRemotePlace(job.location) || (place === '' && job.remoteType === 'remote');
  return [normalizeCompany(job.company), clean(job.title), anywhere ? 'remote' : place].join('|');
}

/**
 * Best guess for sources that have no such field. A bare "remote" or "hybrid" is trusted in the title or location
 * only: descriptions mention remote sites and hybrid vehicles too.
 */
export function detectRemoteType(job: { title: string; location: string; description: string }): RemoteType {
  const head = `${job.title} ${job.location}`.toLowerCase();
  const body = job.description.toLowerCase();
  if (/\bhybrid\b(?! (vehicle|car|cloud|engine|electric))/.test(head)) return 'hybrid';
  if (/\bremote\b|\bwork from home\b/.test(head)) return 'remote';
  if (/\bon[\s-]?site\b/.test(head)) return 'onsite';
  if (
    /\bhybrid (work|schedule|role|position|remote|model|office)|\b(work|role|position|schedule) is hybrid\b/.test(
      body,
    )
  )
    return 'hybrid';
  if (/\b(not|no|isn't|non)[\s-]+(a |currently )?remote\b|\bremote work is not\b/.test(body)) return 'onsite';
  if (
    /\b(fully|100%|completely)[\s-]+remote\b|\bremote[\s-]+(position|role|job|opportunity|first|work)\b|\bwork(ing)? (remotely|from home)\b|\b(role|position|job) is remote\b/.test(
      body,
    )
  )
    return 'remote';
  if (
    /\bon[\s-]?site (role|position|job|work)\b|\b(role|position|job) is on[\s-]?site\b|\bin[\s-]office\b/.test(
      body,
    )
  )
    return 'onsite';
  return 'unknown';
}
