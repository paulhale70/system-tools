/** YYYY-MM-DD in the computer's own time zone. */
export const localDay = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Today at a local "HH:MM". */
export function todayAt(time: string, now: Date): Date {
  const [hours, minutes] = time.split(':').map(Number) as [number, number];
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
}
