import resumeText from '../../fixtures/sample-resume.txt?raw';
import listings from '../../fixtures/sample-jobs.json';
import type { ImportResult } from '@shared/api';
import type { RemoteType, Status } from '@shared/types';
import type { Store } from './db';

interface SampleJob {
  id: string;
  title: string;
  company: string;
  location: string;
  remoteType: RemoteType;
  salaryMin: number | null;
  salaryMax: number | null;
  postedDaysAgo: number;
  description: string;
  history?: [Status, number][];
  nextActionInDays?: number;
  notes?: string[];
}

export const SAMPLE_RESUME_NAME = 'Sample resume';

/** Adds the fixture listings with dates relative to today, so the charts always have something to show. */
export function loadSample(store: Store, now = new Date()): ImportResult {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 9, 30);
  const localDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  return store.db.transaction(() => {
    if (store.resumes.list().length === 0)
      store.resumes.save({ id: null, name: SAMPLE_RESUME_NAME, text: resumeText.trim() });
    let added = 0;
    const samples = listings as unknown as SampleJob[];
    for (const s of samples) {
      const firstDay = Math.max(s.postedDaysAgo, ...(s.history ?? []).map(([, daysAgo]) => daysAgo));
      const seen = day(-firstDay).toISOString();
      const result = store.jobs.upsert(
        {
          source: 'sample',
          sourceJobId: s.id,
          title: s.title,
          company: s.company,
          location: s.location,
          remoteType: s.remoteType,
          salaryMin: s.salaryMin,
          salaryMax: s.salaryMax,
          currency: s.salaryMin === null ? null : 'USD',
          postedAt: seen,
          url: `https://example.com/jobs/${s.id}`,
          description: s.description,
        },
        seen,
      );
      if (!result.added) continue;
      added++;
      for (const [status, daysAgo] of s.history ?? [])
        store.jobs.setStatus(result.id, status, new Date(day(-daysAgo).getTime() + 60_000).toISOString());
      if (s.nextActionInDays !== undefined)
        store.jobs.setNextAction(result.id, localDate(day(s.nextActionInDays)));
      for (const note of s.notes ?? []) store.jobs.addNote(result.id, note, now.toISOString());
    }
    store.resumes.scoreMissing();
    return { added, merged: samples.length - added, problems: [] };
  })();
}

/** Removes the sample listings, and the sample resume if it was not edited. */
export function removeSample(store: Store): { removed: number } {
  const removed = store.jobs.removeSample();
  for (const r of store.resumes.list())
    if (r.name === SAMPLE_RESUME_NAME && r.text === resumeText.trim()) store.resumes.delete(r.id);
  return { removed };
}
