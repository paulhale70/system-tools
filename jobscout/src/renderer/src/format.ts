import type { JobSummary } from '@shared/types';

export function salary(job: Pick<JobSummary, 'salaryMin' | 'salaryMax' | 'currency'>): string {
  const { salaryMin: min, salaryMax: max } = job;
  if (min === null && max === null) return 'Not stated';
  const money = (n: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: job.currency ?? 'USD',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(n);
  if (min !== null && max !== null && min !== max) return `${money(min)} – ${money(max)}`;
  return money((max ?? min) as number);
}

export const day = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A stored calendar date, which has no time zone and must not shift by one day. */
export const calendarDay = (date: string): string =>
  new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const isOverdue = (job: Pick<JobSummary, 'nextActionDate' | 'status'>): boolean =>
  job.nextActionDate !== null && job.status !== 'closed' && job.nextActionDate < today();

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;
