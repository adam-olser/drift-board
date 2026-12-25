import { describe, expect, it } from 'vitest';
import { formatDue, isOverdue } from './due';

describe('due dates', () => {
  it('compares against the local day, on both sides of midnight', () => {
    const justAfterMidnight = new Date(2026, 9, 2, 0, 30);
    const lateEvening = new Date(2026, 9, 1, 23, 30);
    expect(isOverdue('2026-10-01', justAfterMidnight)).toBe(true);
    expect(isOverdue('2026-10-01', lateEvening)).toBe(false);
    expect(isOverdue('2026-10-02', lateEvening)).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
  it('shows the year only when it is not the current one', () => {
    const now = new Date(2026, 5, 1);
    expect(formatDue('2026-10-01', now, 'en-GB')).toBe('1 Oct');
    expect(formatDue('2027-01-05', now, 'en-GB')).toBe('5 Jan 2027');
  });
});
