import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Task } from '@/lib/tasks';

import { dueText } from './dueText';

// Vorgabe M8 (Issue #95): Fälligkeit mit Wochentag (Spec M8, „Im Entwurf gelöst“; DESIGN.md 7 und 8.2). Ab M10 (Issue #141, für
// #144) mit Jahr, wenn es nicht das aktuelle ist.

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
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-01 10:00:00.000Z',
    updated: '2026-12-01 10:00:00.000Z',
    ...fields,
  };
}

describe('dueText', () => {
  afterEach(() => vi.unstubAllEnvs());

  const now = new Date('2026-12-29T12:00:00Z');
  const text = (due_date: string, at = now): string | undefined =>
    dueText(task({ due_date }), at)?.text;

  it('nach heute: Wochentag, Tag und Monat', () => {
    expect(dueText(task({ due_date: '2026-12-30' }), now)).toEqual({
      kind: 'upcoming',
      text: 'Wed 30.12.',
    });
  });

  it('jeder Wochentag, auch über den Jahreswechsel', () => {
    expect(
      ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'].map(
        (day) => text(day),
      ),
    ).toEqual([
      'Thu 31.12.',
      'Fri 01.01.2027',
      'Sat 02.01.2027',
      'Sun 03.01.2027',
      'Mon 04.01.2027',
      'Tue 05.01.2027',
    ]);
  });

  it('am Tag selbst: „Today“', () => {
    expect(dueText(task({ due_date: '2026-12-29' }), now)).toEqual({
      kind: 'today',
      text: 'Today',
    });
  });

  it('ab dem Tag danach: „Overdue 28.12.“, ohne Wochentag', () => {
    expect(dueText(task({ due_date: '2026-12-28' }), now)).toEqual({
      kind: 'overdue',
      text: 'Overdue 28.12.',
    });
    expect(text('2026-02-03')).toBe('Overdue 03.02.');
  });

  it('kein Due date oder erledigt: nichts', () => {
    expect(dueText(task(), now)).toBeNull();
    expect(dueText(task({ due_date: '2026-12-28', status: 'done' }), now)).toBeNull();
  });

  it('auch an wartenden und zurückgestellten Tasks', () => {
    expect(dueText(task({ due_date: '2026-12-29', availability: 'waiting' }), now)?.text).toBe(
      'Today',
    );
    expect(
      dueText(
        task({ due_date: '2026-12-30', availability: 'snoozed', snooze_date: '2026-12-30' }),
        now,
      )?.text,
    ).toBe('Wed 30.12.');
  });

  it('rechnet mit dem Berliner Kalendertag um Mitternacht, im Winter und im Sommer', () => {
    expect(text('2026-12-30', new Date('2026-12-29T22:59:59Z'))).toBe('Wed 30.12.');
    expect(text('2026-12-30', new Date('2026-12-29T23:00:00Z'))).toBe('Today');
    expect(text('2026-12-30', new Date('2026-12-30T23:00:00Z'))).toBe('Overdue 30.12.');
    expect(text('2027-07-01', new Date('2027-06-30T21:59:59Z'))).toBe('Thu 01.07.');
    expect(text('2027-07-01', new Date('2027-06-30T22:00:00Z'))).toBe('Today');
  });

  it('nennt das Jahr nur, wenn es nicht das aktuelle ist, auch nach Mitternacht am 31.12. in Berlin', () => {
    const lastSecond = new Date('2026-12-31T22:59:59Z');
    const newYear = new Date('2026-12-31T23:00:00Z');
    expect(['2026-12-30', '2027-01-01', '2027-01-05'].map((day) => text(day, lastSecond))).toEqual([
      'Overdue 30.12.',
      'Fri 01.01.2027',
      'Tue 05.01.2027',
    ]);
    expect(['2026-12-30', '2027-01-01', '2027-01-05'].map((day) => text(day, newYear))).toEqual([
      'Overdue 30.12.2026',
      'Today',
      'Tue 05.01.',
    ]);
    expect(text('2028-01-01', newYear)).toBe('Sat 01.01.2028');
  });

  it.each(['America/Los_Angeles', 'Pacific/Kiritimati'])(
    'nennt denselben Wochentag auf einem Gerät in %s',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      // Neu laden: Ein Datumsformat merkt sich die Zeitzone, in der es angelegt wurde.
      vi.resetModules();
      const onDevice = await import('./dueText');
      expect(new Date('2026-12-29T12:00:00Z').getDate()).toBe(zone.startsWith('P') ? 30 : 29);
      const there = (due_date: string) => onDevice.dueText(task({ due_date }), now)?.text;
      expect(there('2026-12-30')).toBe('Wed 30.12.');
      expect(there('2026-12-29')).toBe('Today');
    },
  );
});
