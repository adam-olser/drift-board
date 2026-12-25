/** Due dates are calendar days ("2026-09-30"), so "today" is the viewer's day, not UTC's. */
const isoDay = (date: Date) => date.toLocaleDateString('sv-SE'); // Swedish dates are ISO 8601

export const isOverdue = (due: string | null | undefined, now = new Date()): boolean =>
  !!due && due < isoDay(now);

/** "1 Oct" or "Oct 1", as the reader writes it; the year only when it is not this one. */
export function formatDue(due: string, now = new Date(), locale?: string): string {
  const sameYear = due.slice(0, 4) === isoDay(now).slice(0, 4);
  return new Date(`${due}T00:00`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
