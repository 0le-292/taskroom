import { describe, expect, it } from 'vitest';

import { berlinToday, dueLabel } from './dueDate';
import type { Task } from './tasks';

// Vorgabe M3 (Issue #27): Anzeige des Due date in der Aufgabenzeile (Spec M3, User Story 15).

function task(fields: Partial<Task> = {}): Task {
  return {
    id: 't1',
    owner: 'u1',
    title: 'Umzug planen',
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    inbox_at: '2026-12-01 10:00:00.000Z',
    snooze_date: '',
    today_mark: '',
    note: '',
    due_date: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-01 10:00:00.000Z',
    updated: '2026-12-01 10:00:00.000Z',
    ...fields,
  };
}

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

describe('dueLabel', () => {
  const now = new Date('2026-12-17T12:00:00Z');

  it('nach heute: „due 18.12.“', () => {
    expect(dueLabel(task({ due_date: '2026-12-18' }), now)).toEqual({
      kind: 'upcoming',
      date: '18.12.',
    });
    expect(dueLabel(task({ due_date: '2027-01-02' }), now)).toEqual({
      kind: 'upcoming',
      date: '02.01.',
    });
  });

  it('am Tag selbst: „due today“', () => {
    expect(dueLabel(task({ due_date: '2026-12-17' }), now)).toEqual({
      kind: 'today',
      date: '17.12.',
    });
  });

  it('ab dem Tag danach: „overdue“', () => {
    expect(dueLabel(task({ due_date: '2026-12-16' }), now)).toEqual({
      kind: 'overdue',
      date: '16.12.',
    });
    expect(dueLabel(task({ due_date: '2026-11-30' }), now)?.kind).toBe('overdue');
  });

  it('kein Due date oder erledigt: nichts in der Zeile', () => {
    expect(dueLabel(task(), now)).toBeNull();
    expect(
      dueLabel(
        task({ due_date: '2026-12-16', status: 'done', completed_at: '2026-12-17 08:00:00.000Z' }),
        now,
      ),
    ).toBeNull();
  });

  it('auch an wartenden und zurückgestellten Tasks', () => {
    expect(dueLabel(task({ due_date: '2026-12-17', availability: 'waiting' }), now)?.kind).toBe(
      'today',
    );
    expect(
      dueLabel(
        task({ due_date: '2026-12-19', availability: 'snoozed', snooze_date: '2026-12-19' }),
        now,
      )?.kind,
    ).toBe('upcoming');
  });

  it('rechnet mit dem Berliner Kalendertag um Mitternacht', () => {
    const due = task({ due_date: '2026-12-18' });
    expect(dueLabel(due, new Date('2026-12-17T22:59:59Z'))?.kind).toBe('upcoming');
    expect(dueLabel(due, new Date('2026-12-17T23:00:00Z'))?.kind).toBe('today');
    expect(dueLabel(due, new Date('2026-12-18T23:00:00Z'))?.kind).toBe('overdue');
  });

  it('über Sommer- und Winterzeit', () => {
    // Sommerzeitbeginn 28.03.2027: Mitternacht in Berlin ist 23:00 UTC am 27.03.
    const spring = task({ due_date: '2027-03-28' });
    expect(dueLabel(spring, new Date('2027-03-27T22:59:59Z'))?.kind).toBe('upcoming');
    expect(dueLabel(spring, new Date('2027-03-27T23:00:00Z'))?.kind).toBe('today');
    // 29.03. 0:00 Uhr in Berlin ist schon Sommerzeit: 22:00 UTC am 28.03.
    expect(dueLabel(spring, new Date('2027-03-28T21:59:59Z'))?.kind).toBe('today');
    expect(dueLabel(spring, new Date('2027-03-28T22:00:00Z'))?.kind).toBe('overdue');
    // Sommerzeitende 31.10.2027: Mitternacht in Berlin ist 22:00 UTC am 30.10.
    const autumn = task({ due_date: '2027-10-31' });
    expect(dueLabel(autumn, new Date('2027-10-30T21:59:59Z'))?.kind).toBe('upcoming');
    expect(dueLabel(autumn, new Date('2027-10-30T22:00:00Z'))?.kind).toBe('today');
    // 01.11. 0:00 Uhr in Berlin ist Winterzeit: 23:00 UTC am 31.10.
    expect(dueLabel(autumn, new Date('2027-10-31T22:59:59Z'))?.kind).toBe('today');
    expect(dueLabel(autumn, new Date('2027-10-31T23:00:00Z'))?.kind).toBe('overdue');
  });
});
