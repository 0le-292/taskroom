import { describe, expect, it } from 'vitest';

import { addDays, daysBetween, mondayOf, weekdayIndex } from './days';

// Timeline and TEPs count the same days (#155).
describe('Rechnen mit Berliner Tagen', () => {
  it.each([
    ['Ende der Sommerzeit', '2026-10-24', 2, '2026-10-26'],
    ['Beginn der Sommerzeit', '2027-03-27', 2, '2027-03-29'],
    ['Jahreswechsel rückwärts', '2027-01-01', -1, '2026-12-31'],
    ['Schaltjahr', '2028-02-28', 1, '2028-02-29'],
  ])('%s', (_, from, offset, to) => {
    expect(addDays(from, offset)).toBe(to);
    expect(daysBetween(from, to)).toBe(offset);
  });

  it('beginnt die Woche am Montag', () => {
    expect(['2026-12-28', '2027-01-02', '2027-01-03'].map(weekdayIndex)).toEqual([0, 5, 6]);
    expect(['2026-12-28', '2027-01-02', '2027-01-03'].map(mondayOf)).toEqual(
      Array(3).fill('2026-12-28'),
    );
  });
});
