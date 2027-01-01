import { describe, expect, it } from 'vitest';

import {
  isDueToday,
  lastDueDays,
  openTepCount,
  tepGroupsOf,
  tepWeeks,
  WEEKDAYS,
  type Tep,
  type TepRhythm,
  type Weekday,
} from './teps';

// Vorgabe M9 (Issue #120): was die App aus einem TEP ableitet (Spec M9, Stories 2 bis 10; DESIGN.md 8.7).

const EVERY_DAY: Weekday[] = [...WEEKDAYS];

/** Ein TEP mit seinem Verlauf. Was jetzt gilt, steht im letzten Eintrag. */
function tep(
  rhythms: [from: string, days: Weekday[], paused?: 'paused'][],
  done: string[] = [],
): Tep {
  const list = rhythms.map(([from, days, paused]): TepRhythm => ({
    from,
    days,
    paused: paused === 'paused',
  }));
  const now = list.at(-1);
  return {
    id: 'tep000000000001',
    owner: 'u1',
    title: 'Dehnen',
    days: now?.days ?? [],
    paused: now?.paused ?? false,
    rhythms: list,
    done,
    created: '2027-01-01 10:00:00.000Z',
    updated: '2027-01-01 10:00:00.000Z',
  };
}

/** Der zugeklappte Verlauf als Text: `+` geschafft, `-` nicht, `*` am Ende heißt heute. */
function shown(value: Tep, today: string): string[] {
  return lastDueDays(value, today).map(
    (day) => `${day.day} ${day.done ? '+' : '-'}${day.today ? '*' : ''}`,
  );
}

/** Der aufgeklappte Verlauf, je Reihe ein Text mit zwölf Stellen: `.` leer, sonst wie `shown`, heute in Klammern. */
function weeks(value: Tep, today: string): Record<string, string> {
  return Object.fromEntries(
    tepWeeks(value, today).map(({ weekday, weeks: cells }) => [
      weekday,
      cells
        .map((day) => {
          if (day === null) return '.';
          const mark = day.done ? '+' : '-';
          return day.today ? `(${mark})` : mark;
        })
        .join(''),
    ]),
  );
}

describe('lastDueDays', () => {
  it('zeigt nur fällige Tage, ältester zuerst, heute markiert', () => {
    // 01.03.2027 ist ein Montag.
    const value = tep([['2027-03-01', ['mon', 'thu']]], ['2027-03-01', '2027-03-08']);
    expect(shown(value, '2027-03-11')).toEqual([
      '2027-03-01 +',
      '2027-03-04 -',
      '2027-03-08 +',
      '2027-03-11 -*',
    ]);
    // Am Tag danach ist aus „heute offen“ nicht geschafft geworden, ohne dass jemand etwas gespeichert hat.
    expect(shown(value, '2027-03-12')).toEqual([
      '2027-03-01 +',
      '2027-03-04 -',
      '2027-03-08 +',
      '2027-03-11 -',
    ]);
  });

  it('zeigt höchstens sieben, heute eingerechnet', () => {
    const value = tep([['2027-03-01', EVERY_DAY]], ['2027-03-04', '2027-03-10']);
    expect(shown(value, '2027-03-10')).toEqual([
      '2027-03-04 +',
      '2027-03-05 -',
      '2027-03-06 -',
      '2027-03-07 -',
      '2027-03-08 -',
      '2027-03-09 -',
      '2027-03-10 +*',
    ]);
    expect(shown(value, '2027-03-07')).toHaveLength(7);
    expect(shown(value, '2027-03-06')).toHaveLength(6);
  });

  it('beginnt am Tag des Anlegens', () => {
    const value = tep([['2027-03-03', EVERY_DAY]]);
    expect(shown(value, '2027-03-03')).toEqual(['2027-03-03 -*']);
    expect(shown(value, '2027-03-04')).toEqual(['2027-03-03 -', '2027-03-04 -*']);
    // Angelegt an einem Tag, an dem er nicht fällig ist: noch kein Verlauf.
    expect(shown(tep([['2027-03-03', ['mon']]]), '2027-03-07')).toEqual([]);
    // Die Uhr des Geräts geht nach: Der Server ist schon einen Tag weiter.
    expect(shown(tep([['2027-03-03', EVERY_DAY]], ['2027-03-03']), '2027-03-02')).toEqual([]);
  });

  it('lässt nach einer Änderung des Rhythm alles davor stehen', () => {
    const value = tep(
      [
        ['2027-03-01', ['mon', 'thu']],
        ['2027-03-10', ['wed', 'fri']],
      ],
      ['2027-03-04'],
    );
    expect(shown(value, '2027-03-15')).toEqual([
      '2027-03-01 -',
      '2027-03-04 +',
      '2027-03-08 -',
      '2027-03-10 -',
      '2027-03-12 -',
    ]);
  });

  it('zählt pausierte Tage nicht und findet die fälligen davor', () => {
    const value = tep(
      [
        ['2026-09-01', EVERY_DAY],
        ['2026-09-06', EVERY_DAY, 'paused'],
        ['2027-03-01', EVERY_DAY],
      ],
      ['2026-09-05'],
    );
    expect(shown(value, '2027-03-02')).toEqual([
      '2026-09-01 -',
      '2026-09-02 -',
      '2026-09-03 -',
      '2026-09-04 -',
      '2026-09-05 +',
      '2027-03-01 -',
      '2027-03-02 -*',
    ]);
  });

  it('zeigt auch in der Pause den Verlauf davor', () => {
    const value = tep([
      ['2027-03-01', EVERY_DAY],
      ['2027-03-03', EVERY_DAY, 'paused'],
    ]);
    expect(shown(value, '2027-06-01')).toEqual(['2027-03-01 -', '2027-03-02 -']);
  });

  it('lässt einen geschafften Tag geschafft, auch wenn er danach nicht mehr fällig ist', () => {
    const paused = tep(
      [
        ['2027-03-01', EVERY_DAY],
        ['2027-03-03', EVERY_DAY, 'paused'],
      ],
      ['2027-03-03'],
    );
    expect(shown(paused, '2027-03-03')).toEqual(['2027-03-01 -', '2027-03-02 -', '2027-03-03 +*']);
    expect(shown(paused, '2027-03-20')).toEqual(['2027-03-01 -', '2027-03-02 -', '2027-03-03 +']);

    const changed = tep(
      [
        ['2027-03-01', ['wed']],
        ['2027-03-03', ['mon']],
      ],
      ['2027-03-03'],
    );
    expect(shown(changed, '2027-03-08')).toEqual(['2027-03-03 +', '2027-03-08 -*']);
  });

  it.each([
    [
      'über den Jahreswechsel',
      '2026-12-30',
      '2027-01-02',
      ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'],
    ],
    [
      'über den Beginn der Sommerzeit',
      '2027-03-27',
      '2027-03-30',
      ['2027-03-27', '2027-03-28', '2027-03-29', '2027-03-30'],
    ],
    [
      'über das Ende der Sommerzeit',
      '2027-10-30',
      '2027-11-02',
      ['2027-10-30', '2027-10-31', '2027-11-01', '2027-11-02'],
    ],
    ['über den Schalttag', '2028-02-28', '2028-03-01', ['2028-02-28', '2028-02-29', '2028-03-01']],
  ])('%s: jeder Tag genau einmal', (_name, from, today, days) => {
    expect(lastDueDays(tep([[from, EVERY_DAY]]), today).map(({ day }) => day)).toEqual(days);
  });
});

describe('tepWeeks', () => {
  it('zeigt zwölf Wochen, eine Reihe je fälligem Wochentag', () => {
    // Donnerstag, 18.03.2027. Die zwölf Wochen beginnen am Montag, 28.12.2026.
    const value = tep(
      [['2026-06-01', ['mon', 'thu']]],
      ['2026-12-24', '2026-12-28', '2027-03-11', '2027-03-15', '2027-03-18'],
    );
    expect(weeks(value, '2027-03-18')).toEqual({
      mon: '+----------+',
      thu: '----------+(+)',
    });
    expect(tepWeeks(value, '2027-03-18')[0]?.weeks[0]).toEqual({
      day: '2026-12-28',
      done: true,
      today: false,
    });
    expect(tepWeeks(value, '2027-03-18')[1]?.weeks[11]).toEqual({
      day: '2027-03-18',
      done: true,
      today: true,
    });
  });

  it('lässt kommende Tage dieser Woche leer', () => {
    const value = tep([['2026-06-01', ['sun', 'wed', 'tue']]]);
    expect(weeks(value, '2027-03-16')).toEqual({
      tue: '-----------(-)',
      wed: '-----------.',
      sun: '-----------.',
    });
  });

  it('wechselt am Montag auf die neue Woche', () => {
    const value = tep([['2026-06-01', ['mon', 'sun']]], ['2027-03-14']);
    expect(weeks(value, '2027-03-14')).toEqual({ mon: '------------', sun: '-----------(+)' });
    expect(weeks(value, '2027-03-15')).toEqual({ mon: '-----------(-)', sun: '----------+.' });
  });

  it('lässt vor dem Anlegen und in der Pause die Stelle leer', () => {
    const value = tep(
      [
        ['2027-02-03', ['mon', 'fri']],
        ['2027-02-19', ['mon', 'fri'], 'paused'],
        ['2027-03-10', ['mon', 'fri']],
      ],
      ['2027-02-12', '2027-02-19'],
    );
    expect(weeks(value, '2027-03-17')).toEqual({
      mon: '......--...-',
      fri: '.....-++..-.',
    });
  });

  it('zeigt nach einer Änderung die Reihen beider Rhythms', () => {
    const value = tep([
      ['2027-02-22', ['mon']],
      ['2027-03-10', ['fri']],
    ]);
    expect(weeks(value, '2027-03-17')).toEqual({ mon: '........---.', fri: '..........-.' });
  });

  it('zeigt keine Reihe für Wochentage, an denen er in dieser Zeit nie fällig war', () => {
    // Bis Dezember auch dienstags, das liegt länger als zwölf Wochen zurück.
    const value = tep([
      ['2026-06-01', ['tue', 'sat']],
      ['2026-12-25', ['sat']],
    ]);
    expect(Object.keys(weeks(value, '2027-03-18'))).toEqual(['sat']);
    expect(tepWeeks(tep([['2027-03-16', ['mon']]]), '2027-03-18')).toEqual([]);
  });

  it.each([
    ['über die Sommerzeit', '2027-04-15'],
    ['über die Winterzeit', '2027-11-18'],
    ['über den Schalttag', '2028-03-16'],
    ['über den Jahreswechsel', '2027-01-14'],
  ])('%s steht jeder Tag unter seinem Wochentag', (_name, today) => {
    const rows = tepWeeks(tep([['2026-01-01', EVERY_DAY]]), today);
    expect(rows.map(({ weekday }) => weekday)).toEqual(EVERY_DAY);
    const days = rows.flatMap(({ weekday, weeks: cells }, index) => {
      expect(cells).toHaveLength(12);
      return cells.flatMap((cell) => {
        if (!cell) return [];
        expect((new Date(cell.day).getUTCDay() + 6) % 7, `${weekday} ${cell.day}`).toBe(index);
        return [cell.day];
      });
    });
    // Alle sind Donnerstage: elf volle Wochen und vier Tage.
    expect(new Set(days).size).toBe(11 * 7 + 4);
    expect(days.toSorted().at(-1)).toBe(today);
  });
});

describe('heute', () => {
  const thursday = '2027-03-04';

  it('ist fällig, was der Rhythm heute nennt', () => {
    const value = tep([['2027-03-01', ['mon', 'thu']]]);
    expect(isDueToday(value, thursday)).toBe(true);
    expect(isDueToday(value, '2027-03-05')).toBe(false);
    expect(isDueToday(tep([['2027-03-01', EVERY_DAY]], [thursday]), thursday)).toBe(true);
  });

  it('gilt der neue Rhythm schon am Tag der Änderung', () => {
    const value = tep([
      ['2027-03-01', ['mon']],
      [thursday, ['thu']],
    ]);
    expect(isDueToday(value, thursday)).toBe(true);
  });

  it('ist in der Pause nichts fällig, auch nichts Geschafftes', () => {
    const rhythms: Parameters<typeof tep>[0] = [
      ['2027-03-01', EVERY_DAY],
      [thursday, EVERY_DAY, 'paused'],
    ];
    expect(isDueToday(tep(rhythms), thursday)).toBe(false);
    expect(isDueToday(tep(rhythms, [thursday]), thursday)).toBe(false);
  });

  it('behält ein heute geschaffter sein Kästchen, auch wenn der Rhythm heute nicht mehr nennt', () => {
    const value = tep(
      [
        ['2027-03-01', ['thu']],
        [thursday, ['fri']],
      ],
      [thursday],
    );
    expect(isDueToday(value, thursday)).toBe(true);
    expect(isDueToday(value, '2027-03-11')).toBe(false);
  });

  it('zählt die Sidebar nur die offenen', () => {
    const teps = [
      tep([['2027-03-01', EVERY_DAY]]),
      tep([['2027-03-01', ['thu']]]),
      tep([['2027-03-01', EVERY_DAY]], [thursday]),
      tep([['2027-03-01', ['fri']]]),
      tep([['2027-03-01', EVERY_DAY, 'paused']]),
    ];
    expect(openTepCount(teps, thursday)).toBe(2);
    expect(openTepCount([], thursday)).toBe(0);
    // Um Mitternacht zählt mit denselben Daten der neue Tag: Der geschaffte ist wieder offen, der vom Donnerstag nicht.
    expect(openTepCount(teps, '2027-03-05')).toBe(3);
  });

  it('gruppiert die Ansicht in der Reihenfolge des Anlegens, Abhaken verschiebt nichts', () => {
    const named = (id: string, created: string, value: Tep): Tep => ({ ...value, id, created });
    const first = '2027-03-01 08:00:00.000Z';
    const teps = [
      named('e', '2027-03-01 12:00:00.000Z', tep([['2027-03-01', EVERY_DAY]])),
      named('c', '2027-03-01 10:00:00.000Z', tep([['2027-03-01', ['thu']]], [thursday])),
      named('f', '2027-03-01 07:00:00.000Z', tep([['2027-03-01', ['fri']]])),
      named('b', first, tep([['2027-03-01', EVERY_DAY]])),
      named('a', first, tep([['2027-03-01', EVERY_DAY]])),
      named('g', '2027-03-01 06:00:00.000Z', tep([['2027-03-01', EVERY_DAY, 'paused']])),
      named('d', '2027-03-01 09:00:00.000Z', tep([['2027-03-01', ['wed']]])),
    ];
    const before = [...teps];
    const idsOf = (today: string) => {
      const { due, notToday, paused } = tepGroupsOf(teps, today);
      return [due, notToday, paused].map((group) => group.map(({ id }) => id).join(''));
    };
    expect(idsOf(thursday)).toEqual(['abce', 'fd', 'g']);
    expect(idsOf('2027-03-05')).toEqual(['fabe', 'dc', 'g']);
    expect(teps).toEqual(before);
  });
});
