import { afterEach, describe, expect, it, vi } from 'vitest';
import { oldestFirst } from './order';

describe('oldestFirst', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sortiert nach Anlagezeit, bei gleicher nach id', () => {
    const later = { id: 'a', created: '2026-12-02 08:00:00.000Z' };
    const second = { id: 'b', created: '2026-12-01 08:00:00.000Z' };
    const first = { id: 'a', created: '2026-12-01 08:00:00.000Z' };
    expect([later, second, first].sort(oldestFirst)).toEqual([first, second, later]);
  });

  it('hängt nicht von der Sprache des Geräts ab', () => {
    // Dänisch sortiert „aa“ hinter „z“; die Datenbank tut das nie.
    const danish = new Intl.Collator('da');
    vi.spyOn(String.prototype, 'localeCompare').mockImplementation(function (
      this: string,
      other: string,
    ) {
      return danish.compare(String(this), other);
    });
    const created = '2026-12-01 08:00:00.000Z';
    const aa = { id: 'aa', created };
    const z = { id: 'z', created };
    expect([z, aa].sort(oldestFirst)).toEqual([aa, z]);
  });
});
