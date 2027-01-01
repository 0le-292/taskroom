import { describe, expect, it } from 'vitest';

import { berlinToday, formatDate, formatShortDate, purgeDate } from './format';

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

describe('berlinToday', () => {
  it('ist der Kalendertag in Berlin, nicht in UTC', () => {
    expect(berlinToday(new Date('2026-12-17T12:00:00Z'))).toBe('2026-12-17');
    // 23:30 UTC am 17.12. ist in Berlin schon der 18.12.
    expect(berlinToday(new Date('2026-12-17T23:30:00Z'))).toBe('2026-12-18');
    expect(berlinToday(new Date('2026-12-17T22:59:59Z'))).toBe('2026-12-17');
    // Sommerzeit: 22:30 UTC am 30.06. ist in Berlin 0:30 Uhr am 01.07.
    expect(berlinToday(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01');
  });
});

// Vorgabe M10 (Issue #141) für #144: Jahr nur, wenn es nicht das aktuelle ist (Spec M10, Story 27; DESIGN.md 7).
describe('formatShortDate', () => {
  it('nennt das Jahr nur, wenn es nicht das aktuelle ist', () => {
    expect(formatShortDate('2027-03-15', '2027-01-04')).toBe('15.03.');
    expect(formatShortDate('2027-12-31', '2027-01-01')).toBe('31.12.');
    expect(formatShortDate('2028-01-01', '2027-01-04')).toBe('01.01.2028');
    expect(formatShortDate('2025-11-27', '2027-01-04')).toBe('27.11.2025');
  });

  it('wechselt um Mitternacht am 31.12., auch wenn es nur einen Tag entfernt ist', () => {
    expect(formatShortDate('2027-01-01', '2026-12-31')).toBe('01.01.2027');
    expect(formatShortDate('2027-01-01', '2027-01-01')).toBe('01.01.');
    expect(formatShortDate('2026-12-31', '2027-01-01')).toBe('31.12.2026');
  });
});
