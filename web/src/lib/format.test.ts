import { describe, expect, it } from 'vitest';

import { formatDate, purgeDate } from './format';

describe('formatDate', () => {
  it('schreibt das Datum deutsch: Tag.Monat.Jahr mit fuehrenden Nullen', () => {
    expect(formatDate('2026-12-13 10:00:00.000Z')).toBe('13.12.2026');
    expect(formatDate('2027-01-05 10:00:00.000Z')).toBe('05.01.2027');
  });

  it('rechnet in Europe/Berlin, nicht in UTC', () => {
    // 23:30 UTC am 31.12. ist in Berlin schon der 01.01.
    expect(formatDate('2026-12-31 23:30:00.000Z')).toBe('01.01.2027');
    // Sommerzeit: 22:30 UTC am 30.06. ist in Berlin 00:30 am 01.07.
    expect(formatDate('2026-06-30 22:30:00.000Z')).toBe('01.07.2026');
  });
});

describe('purgeDate', () => {
  it('nennt den Tag 30 Tage nach dem Delete (Spec M1, User Story 23)', () => {
    expect(purgeDate('2026-12-13 10:00:00.000Z')).toBe('12.01.2027');
  });

  it('rechnet ebenfalls in Europe/Berlin', () => {
    // 23:30 UTC am 12.12. ist in Berlin schon der 13.12.
    expect(purgeDate('2026-12-12 23:30:00.000Z')).toBe('12.01.2027');
  });
});
