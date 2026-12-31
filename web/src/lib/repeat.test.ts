import { describe, expect, it } from 'vitest';

import {
  maxShowInInbox,
  nextDueDate,
  parseShowInInbox,
  repeatPatch,
  type Repeat,
  type RepeatFields,
} from './repeat';

// Vorgabe M9 (Issue #120): Repeat in der App (Spec M9, Stories 19 bis 23). Dieselben Reihen von Tagen prüft
// server/m9_repeat_test.go am Server: Der Toast nennt genau das Datum, das die nächste Task bekommt.

function task(due: string, repeat: Repeat, day = Number(due.slice(8)), show = 0): RepeatFields {
  return { due_date: due, repeat, repeat_day: repeat === '' ? 0 : day, show_in_inbox: show };
}

describe('nextDueDate', () => {
  it.each<[string, Repeat, string[]]>([
    ['gewöhnlich, über den Jahreswechsel', 'monthly', ['2027-11-15', '2027-12-15', '2028-01-15']],
    [
      'der 31.',
      'monthly',
      [
        '2027-01-31',
        '2027-02-28',
        '2027-03-31',
        '2027-04-30',
        '2027-05-31',
        '2027-06-30',
        '2027-07-31',
        '2027-08-31',
      ],
    ],
    ['der 31. im Schaltjahr', 'monthly', ['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31']],
    ['der 30.', 'monthly', ['2027-01-30', '2027-02-28', '2027-03-30', '2027-04-30']],
    ['der 29.', 'monthly', ['2027-01-29', '2027-02-28', '2027-03-29']],
    ['der 28. bleibt der 28.', 'monthly', ['2027-02-28', '2027-03-28']],
    ['der Erste, über die Sommerzeit', 'monthly', ['2027-03-01', '2027-04-01', '2027-05-01']],
    ['jährlich', 'yearly', ['2027-03-01', '2028-03-01', '2029-03-01']],
    [
      'jährlich am 29. Februar',
      'yearly',
      ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'],
    ],
  ])('%s', (_name, repeat, dates) => {
    const day = Number(dates[0]?.slice(8));
    const next = dates.slice(0, -1).map((due) => nextDueDate(task(due, repeat, day)));
    expect(next).toEqual(dates.slice(1));
  });

  it('hängt nicht vom Vorlauf ab', () => {
    expect(nextDueDate(task('2027-01-31', 'monthly', 31, 27))).toBe('2027-02-28');
  });

  it('ohne Repeat oder ohne Due date kommt keine nächste', () => {
    expect(nextDueDate(task('2027-01-31', ''))).toBeNull();
    expect(nextDueDate(task('', '', 0))).toBeNull();
    expect(nextDueDate(task('', 'monthly', 31))).toBeNull();
  });

  it('nimmt das Due date, wenn der gemerkte Tag nicht dazu passt', () => {
    expect(nextDueDate(task('2027-02-15', 'monthly', 31))).toBe('2027-03-15');
    expect(nextDueDate(task('2027-02-28', 'monthly', 31))).toBe('2027-03-31');
    expect(nextDueDate(task('2027-02-28', 'monthly', 15))).toBe('2027-03-28');
  });
});

describe('Show in inbox', () => {
  it('ist monatlich höchstens 27, jährlich höchstens 364 Tage', () => {
    expect(maxShowInInbox('monthly')).toBe(27);
    expect(maxShowInInbox('yearly')).toBe(364);
  });

  it('bleibt beim Wechsel von Repeat, soweit es passt', () => {
    expect(repeatPatch(task('2027-01-31', 'monthly', 31, 7), 'yearly')).toEqual({
      repeat: 'yearly',
      show_in_inbox: 7,
    });
    expect(repeatPatch(task('2027-01-31', 'yearly', 31, 27), 'monthly')).toEqual({
      repeat: 'monthly',
      show_in_inbox: 27,
    });
    expect(repeatPatch(task('2027-01-31', 'yearly', 31, 300), 'monthly')).toEqual({
      repeat: 'monthly',
      show_in_inbox: 27,
    });
    expect(repeatPatch(task('2027-01-31', ''), 'monthly')).toEqual({
      repeat: 'monthly',
      show_in_inbox: 0,
    });
    expect(repeatPatch(task('2027-01-31', 'monthly', 31, 7), '')).toEqual({
      repeat: '',
      show_in_inbox: 0,
    });
  });

  it('nimmt unter Custom nur ganze Tage in den Grenzen', () => {
    expect(parseShowInInbox('1', 'monthly')).toBe(1);
    expect(parseShowInInbox(' 27 ', 'monthly')).toBe(27);
    expect(parseShowInInbox('28', 'yearly')).toBe(28);
    expect(parseShowInInbox('364', 'yearly')).toBe(364);
    for (const text of ['', ' ', '0', '-1', '28', '1,5', '1.5', '1e1', '0x5', 'drei', '3 days']) {
      expect(parseShowInInbox(text, 'monthly'), text).toBeUndefined();
    }
    expect(parseShowInInbox('365', 'yearly')).toBeUndefined();
  });
});
