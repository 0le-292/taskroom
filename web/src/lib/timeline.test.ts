import { describe, expect, it } from 'vitest';

import type { BlockedBy } from './blockers';
import { formatDayRange } from './format';
import { at, done, snoozed, task, tool, trashed, waiting } from './m10.fixtures';
import { newToolKindsOf, type ProjectToolData } from './projectTools';
import type { Task } from './tasks';
import {
  agendaOf,
  barSpanOf,
  calendarWeeksOf,
  mondayOf,
  snoozeUntilStart,
  timelineOf,
  timelineTasksOf,
  weeksRowsOf,
  weekTitleOf,
  type Period,
  type PlannedTask,
  type TimelineData,
} from './timeline';

// Vorgabe M10 (Issue #141) für #143: was die App aus der Timeline ableitet (Spec M10, Stories 2, 6, 7 und 13; DESIGN.md 8.8).
// Der 04.01.2027 ist ein Montag.

function period(taskId: string, starts_on: string, ends_on = starts_on, timeline = 't1'): Period {
  return {
    id: `${timeline}:${taskId}`,
    owner: 'u1',
    timeline,
    task: taskId,
    starts_on,
    ends_on,
    created: at(1),
    updated: at(1),
  };
}

function timelines(...periods: Period[]): TimelineData {
  return { timelines: [tool('t2', 1, 'p2'), tool('t1')], periods };
}

/** `a` wird von `b` aufgehalten. */
function blocked(a: string, b: string): BlockedBy {
  return { id: `${a}<${b}`, owner: 'u1', task: a, blocker: b, created: at(1) };
}

/** Was die Timeline aus diesen Tasks macht, jede mit ihrer Period. */
function planned(
  entries: [task: Task, starts_on: string, ends_on?: string][],
  blockedBy: BlockedBy[] = [],
): PlannedTask[] {
  return timelineTasksOf(
    timelines(...entries.map(([{ id }, from, to]) => period(id, from, to))),
    entries.map(([value]) => value),
    blockedBy,
    't1',
  ).planned;
}

const titles = (list: readonly PlannedTask[]) => list.map(({ task: { title } }) => title);

describe('timelineOf und das Menü +', () => {
  it('findet die Timeline eines Project', () => {
    expect(timelineOf(timelines(), 'p1')?.id).toBe('t1');
    expect(timelineOf(timelines(), 'p3')).toBeUndefined();
    expect(timelineOf(undefined, 'p1')).toBeUndefined();
  });

  it('bietet im Menü + Timeline nur an, wenn es noch keine gibt', () => {
    const data: ProjectToolData = {
      boards: undefined,
      matrices: undefined,
      timelines: timelines(),
    };
    expect(newToolKindsOf(data, 'p3')).toEqual(['board', 'timeline', 'matrix']);
    expect(newToolKindsOf(data, 'p1')).toEqual(['board', 'matrix']);
    // Noch nicht geladen: lieber kurz nicht anbieten als einen Eintrag, den der Server ablehnt.
    expect(newToolKindsOf({ ...data, timelines: undefined }, 'p3')).toEqual(['board', 'matrix']);
  });
});

describe('timelineTasksOf', () => {
  it('zeigt alle offenen Tasks des Project, erledigte nur mit Period', () => {
    const tasks = [
      task('später angelegt', 5),
      task('ohne Period', 2, waiting),
      task('geplant', 3),
      task('erledigt und geplant', 1, done),
      task('erledigt', 1, done),
      task('im Trash', 1, trashed),
      task('geplant, im Trash', 1, trashed),
      task('anderes Project', 1, { project: 'p2' }),
      task('umgezogen', 1, { project: 'p2' }),
      task('ohne Project', 1, { project: '' }),
    ];
    const data = timelines(
      period('geplant', '2027-01-14'),
      period('erledigt und geplant', '2027-01-05'),
      period('geplant, im Trash', '2027-01-06'),
      period('umgezogen', '2027-01-07'),
      period('noch nicht geladen', '2027-01-08'),
      period('ohne Period', '2027-01-09', '2027-01-09', 't2'),
    );
    const shown = timelineTasksOf(data, tasks, [], 't1');
    expect(titles(shown.planned)).toEqual(['erledigt und geplant', 'geplant']);
    expect(shown.unplanned.map(({ title }) => title)).toEqual(['ohne Period', 'später angelegt']);
    expect(shown.planned[1]?.period).toEqual(period('geplant', '2027-01-14'));
  });

  it('ist ohne Daten und für eine gelöschte Timeline leer', () => {
    const empty = { planned: [], unplanned: [] };
    expect(timelineTasksOf(undefined, [task('a')], [], 't1')).toEqual(empty);
    expect(timelineTasksOf(timelines(), [task('a')], [], 'gelöscht')).toEqual(empty);
  });

  it('sortiert nach Beginn, dann Ende, dann früher angelegt', () => {
    expect(
      titles(
        planned([
          [task('später angelegt', 9), '2027-01-14', '2027-01-16'],
          [task('endet zuletzt'), '2027-01-14', '2027-01-20'],
          [task('beginnt später'), '2027-01-15'],
          [task('früher angelegt', 2), '2027-01-14', '2027-01-16'],
          [task('im alten Jahr'), '2026-12-31', '2027-02-01'],
        ]),
      ),
    ).toEqual([
      'im alten Jahr',
      'früher angelegt',
      'später angelegt',
      'endet zuletzt',
      'beginnt später',
    ]);
  });

  it('macht machbare und wartende kräftig, Snoozed und Blocked heller, erledigte grau', () => {
    const list = planned(
      [
        [task('machbar'), '2027-01-01'],
        [task('wartet', 1, waiting), '2027-01-02'],
        [task('zurückgestellt', 1, snoozed), '2027-01-03'],
        [task('blockiert'), '2027-01-04'],
        [task('erledigt', 1, done), '2027-01-05'],
        [task('Blocker erledigt'), '2027-01-06'],
      ],
      [blocked('blockiert', 'machbar'), blocked('Blocker erledigt', 'erledigt')],
    );
    expect(list.map(({ task: { title }, tone }) => [title, tone])).toEqual([
      ['machbar', 'strong'],
      ['wartet', 'strong'],
      ['zurückgestellt', 'light'],
      ['blockiert', 'light'],
      ['erledigt', 'done'],
      ['Blocker erledigt', 'strong'],
    ]);
  });
});

describe('Warnungen', () => {
  it('warnt, wenn die Task nach ihrem Due date endet', () => {
    const due = { due_date: '2027-01-15' };
    const warns = (fields: Partial<Task>, ends_on: string) =>
      planned([[task('a', 1, fields), '2027-01-14', ends_on]])[0]?.endsAfterDue;
    expect(warns(due, '2027-01-14')).toBe(false);
    expect(warns(due, '2027-01-15')).toBe(false);
    expect(warns(due, '2027-01-16')).toBe(true);
    expect(warns({ ...due, ...waiting }, '2027-01-16')).toBe(true);
    expect(warns({ ...due, ...snoozed }, '2027-01-16')).toBe(true);
    expect(warns({ ...due, ...done }, '2027-01-16')).toBe(false);
    expect(warns({}, '2027-01-16')).toBe(false);
  });

  /** Der Titel in der Warnung an `a`, das am 14.01. beginnt. */
  const before = (fields: Partial<Task>, ...blockers: [Task, ends_on?: string][]) => {
    const tasks = [task('a', 1, fields), ...blockers.map(([value]) => value)];
    const periods = blockers.flatMap(([{ id }, ends_on]) =>
      ends_on ? [period(id, '2027-01-04', ends_on)] : [],
    );
    const list = timelineTasksOf(
      timelines(period('a', '2027-01-14', '2027-01-16'), ...periods),
      tasks,
      blockers.map(([{ id }]) => blocked('a', id)),
      't1',
    ).planned;
    return list.find(({ task: { id } }) => id === 'a')?.startsBefore?.title ?? null;
  };

  it('warnt, wenn sie beginnt, bevor ein offener Blocker zu Ende ist', () => {
    expect(before({}, [task('b'), '2027-01-13'])).toBeNull();
    // Der letzte Tag des Blockers zählt noch zu ihm.
    expect(before({}, [task('b'), '2027-01-14'])).toBe('b');
    expect(before({}, [task('b'), '2027-01-20'])).toBe('b');
    expect(before(snoozed, [task('b'), '2027-01-20'])).toBe('b');
    expect(before(waiting, [task('b', 1, snoozed), '2027-01-20'])).toBe('b');
  });

  it('nennt von mehreren den, der am spätesten endet', () => {
    expect(
      before({}, [task('b'), '2027-01-15'], [task('c'), '2027-01-25'], [task('d'), '2027-01-20']),
    ).toBe('c');
  });

  it('warnt nicht vor erledigten, gelöschten und ungeplanten Blockern und nicht an erledigten', () => {
    expect(before({}, [task('b', 1, done), '2027-01-20'])).toBeNull();
    expect(before({}, [task('b', 1, trashed), '2027-01-20'])).toBeNull();
    expect(before({}, [task('b')])).toBeNull();
    expect(before(done, [task('b'), '2027-01-20'])).toBeNull();
  });

  it('warnt nicht, solange die Verbindungen nicht geladen sind', () => {
    const data = timelines(period('a', '2027-01-14'), period('b', '2027-01-20'));
    const list = timelineTasksOf(data, [task('a'), task('b')], undefined, 't1').planned;
    expect(list.map(({ startsBefore, tone }) => [startsBefore, tone])).toEqual([
      [null, 'strong'],
      [null, 'strong'],
    ]);
  });
});

describe('Until it starts', () => {
  const offered = (today: string) => snoozeUntilStart({ starts_on: '2027-01-14' }, today);

  it('gibt es nur, wenn der Beginn nach heute liegt', () => {
    expect(offered('2027-01-04')).toBe('2027-01-14');
    expect(offered('2027-01-13')).toBe('2027-01-14');
    // Ab Mitternacht an ihrem ersten Tag ist es vorbei.
    expect(offered('2027-01-14')).toBeNull();
    expect(offered('2027-01-20')).toBeNull();
    expect(snoozeUntilStart(undefined, '2027-01-04')).toBeNull();
  });
});

describe('Wochen', () => {
  it.each([
    ['2027-01-04', '2027-01-04'],
    ['2027-01-10', '2027-01-04'],
    ['2027-01-03', '2026-12-28'],
    ['2028-03-01', '2028-02-28'],
    // In diesen Wochen wechselt die Uhr.
    ['2027-03-28', '2027-03-22'],
    ['2027-10-31', '2027-10-25'],
  ])('der %s liegt in der Woche ab %s', (day, monday) => {
    expect(mondayOf(day)).toBe(monday);
  });

  // Nach dem gedruckten Kalender: 2020 und 2026 haben 53 Wochen, 2027 hat 52.
  it.each([
    ['2026-12-21', 52],
    ['2026-12-28', 53],
    ['2027-01-04', 1],
    ['2027-03-29', 13],
    ['2027-11-01', 44],
    ['2027-12-27', 52],
    ['2028-01-03', 1],
    ['2024-12-30', 1],
    ['2020-12-28', 53],
  ])('die Woche ab %s ist Week %i', (monday, week) => {
    expect(weekTitleOf(monday, '2030-06-01')).toEqual({ kind: 'number', week });
  });

  it('heißt This week und Next week, auch über den Jahreswechsel', () => {
    const shown = (today: string) =>
      ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((monday) => {
        const title = weekTitleOf(monday, today);
        return title.kind === 'number' ? title.week : title.kind;
      });
    expect(shown('2026-12-28')).toEqual([52, 'this', 'next', 2]);
    expect(shown('2027-01-03')).toEqual([52, 'this', 'next', 2]);
    // Montag um Mitternacht rückt alles weiter.
    expect(shown('2027-01-04')).toEqual([52, 53, 'this', 'next']);
  });
});

describe('barSpanOf', () => {
  const span = (starts_on: string, ends_on: string, days = 14) =>
    barSpanOf({ starts_on, ends_on }, '2027-01-04', days);

  it('zählt die Tage ab dem ersten des Ausschnitts, Beginn und Ende zählen mit', () => {
    expect(span('2027-01-04', '2027-01-04')).toEqual({
      from: 0,
      to: 0,
      cutStart: false,
      cutEnd: false,
    });
    expect(span('2027-01-09', '2027-01-17')).toEqual({
      from: 5,
      to: 13,
      cutStart: false,
      cutEnd: false,
    });
  });

  it('schneidet ab, was aus dem Bild ragt', () => {
    expect(span('2026-12-28', '2027-01-05')).toEqual({
      from: 0,
      to: 1,
      cutStart: true,
      cutEnd: false,
    });
    expect(span('2027-01-15', '2027-01-18')).toEqual({
      from: 11,
      to: 13,
      cutStart: false,
      cutEnd: true,
    });
    expect(span('2026-01-01', '2028-01-01', 7)).toEqual({
      from: 0,
      to: 6,
      cutStart: true,
      cutEnd: true,
    });
  });

  it('sagt, auf welcher Seite sie ganz außerhalb liegt', () => {
    expect(span('2026-12-28', '2027-01-03')).toBe('before');
    expect(span('2027-01-18', '2027-01-18')).toBe('after');
  });

  it('verrutscht nicht, wenn die Uhr umgestellt wird', () => {
    expect(barSpanOf({ starts_on: '2027-03-28', ends_on: '2027-03-29' }, '2027-03-22', 14)).toEqual(
      { from: 6, to: 7, cutStart: false, cutEnd: false },
    );
    expect(barSpanOf({ starts_on: '2027-10-31', ends_on: '2027-11-01' }, '2027-10-25', 14)).toEqual(
      { from: 6, to: 7, cutStart: false, cutEnd: false },
    );
  });
});

describe('weeksRowsOf', () => {
  it('lässt nur erledigte außerhalb des Ausschnitts weg', () => {
    const list = planned([
      [task('offen, davor'), '2026-12-21'],
      [task('erledigt, davor', 1, done), '2026-12-22'],
      [task('erledigt, ragt hinein', 1, done), '2027-01-01', '2027-01-04'],
      [task('erledigt, danach', 1, done), '2027-01-18'],
      [task('offen, danach'), '2027-01-19'],
    ]);
    expect(titles(weeksRowsOf(list, '2027-01-04', 14))).toEqual([
      'offen, davor',
      'erledigt, ragt hinein',
      'offen, danach',
    ]);
  });
});

describe('calendarWeeksOf', () => {
  /** Je Woche die Zeilen als Text: sieben Stellen, `<` und `>` heißen: geht in der Nachbarwoche weiter. */
  const drawn = (list: readonly PlannedTask[], firstMonday: string) =>
    calendarWeeksOf(list, firstMonday).map(({ monday, bars }) => {
      const rows: string[][] = [];
      for (const { planned: entry, row, from, to, cutStart, cutEnd } of bars) {
        const cells = (rows[row] ??= Array.from({ length: 7 }, () => '.'));
        for (let day = from; day <= to; day++) {
          expect(cells[day], `${entry.task.title} liegt über einem anderen Balken`).toBe('.');
          cells[day] = entry.task.title;
        }
        if (cutStart) cells[from] = '<';
        if (cutEnd) cells[to] = '>';
      }
      return [monday, ...Array.from(rows, (cells) => cells.join(''))];
    });

  it('zeigt fünf Wochen, auch leere', () => {
    expect(drawn([], '2026-12-28')).toEqual([
      ['2026-12-28'],
      ['2027-01-04'],
      ['2027-01-11'],
      ['2027-01-18'],
      ['2027-01-25'],
    ]);
  });

  it('teilt Balken an der Woche und legt gleichzeitige untereinander', () => {
    const list = planned([
      [task('A'), '2027-01-01', '2027-01-05'],
      [task('B'), '2027-01-04', '2027-01-06'],
      [task('C'), '2027-01-06', '2027-01-08'],
      [task('D'), '2027-01-07', '2027-01-19'],
      [task('E', 1, done), '2027-01-09'],
      [task('F'), '2027-01-31', '2027-02-02'],
    ]);
    expect(drawn(list, '2026-12-28')).toEqual([
      ['2026-12-28', '....AA>'],
      // A, dann B darunter; C passt am Mittwoch wieder neben A, D am Donnerstag neben B.
      ['2027-01-04', '<ACCCE.', 'BBBDDD>'],
      ['2027-01-11', '<DDDDD>'],
      ['2027-01-18', '<D.....'],
      ['2027-01-25', '......>'],
    ]);
  });

  it('legt zwei, die sich nur an einem Tag treffen, nicht nebeneinander', () => {
    const list = planned([
      [task('A'), '2027-01-04', '2027-01-06'],
      [task('B'), '2027-01-06', '2027-01-08'],
    ]);
    expect(drawn(list, '2027-01-04')[0]).toEqual(['2027-01-04', 'AAA....', '..BBB..']);
  });

  it('lässt weg, was außerhalb liegt', () => {
    const list = planned([
      [task('davor'), '2026-12-27'],
      [task('danach'), '2027-02-01'],
    ]);
    expect(calendarWeeksOf(list, '2026-12-28').flatMap(({ bars }) => bars)).toEqual([]);
  });
});

describe('agendaOf', () => {
  const shown = (list: readonly PlannedTask[], today: string) =>
    agendaOf(list, today).map(({ monday, planned: entries }) => [monday, ...titles(entries)]);

  const list = () =>
    planned([
      [task('lange vorbei'), '2026-12-14', '2026-12-16'],
      [task('läuft seit Dezember'), '2026-12-30', '2027-01-15'],
      [task('endete am Montag'), '2026-12-31', '2027-01-04'],
      [task('erledigt', 1, done), '2027-01-05'],
      [task('diese Woche'), '2027-01-07', '2027-01-20'],
      [task('nächste Woche'), '2027-01-11'],
      [task('im Februar'), '2027-02-07'],
    ]);

  it('zeigt jede offene Task einmal, in der Woche ihres Beginns oder unter dieser', () => {
    expect(shown(list(), '2027-01-06')).toEqual([
      ['2026-12-14', 'lange vorbei'],
      ['2027-01-04', 'läuft seit Dezember', 'endete am Montag', 'diese Woche'],
      ['2027-01-11', 'nächste Woche'],
      ['2027-02-01', 'im Februar'],
    ]);
  });

  it('rückt am Montag um Mitternacht weiter, mit denselben Daten', () => {
    expect(shown(list(), '2027-01-10')).toEqual(shown(list(), '2027-01-06'));
    expect(shown(list(), '2027-01-11')).toEqual([
      ['2026-12-14', 'lange vorbei'],
      // Vorbei und noch offen: wieder unter der Woche ihres Beginns.
      ['2026-12-28', 'endete am Montag'],
      ['2027-01-11', 'läuft seit Dezember', 'diese Woche', 'nächste Woche'],
      ['2027-02-01', 'im Februar'],
    ]);
  });

  it('ist ohne offene Tasks leer', () => {
    expect(agendaOf([], '2027-01-06')).toEqual([]);
    expect(agendaOf(planned([[task('a', 1, done), '2027-01-06']]), '2027-01-06')).toEqual([]);
  });
});

describe('formatDayRange', () => {
  it.each([
    ['2027-01-14', '2027-01-16', '14.01. – 16.01.'],
    ['2027-01-14', '2027-01-14', '14.01.'],
    ['2026-12-28', '2027-01-24', '28.12. – 24.01.'],
    ['2026-12-14', '2026-12-16', '14.12. – 16.12.2026'],
    ['2026-12-14', '2026-12-14', '14.12.2026'],
    ['2027-12-27', '2028-01-02', '27.12. – 02.01.2028'],
    // Erst ab einem Jahr Länge wäre der Beginn nicht mehr eindeutig.
    ['2026-01-15', '2027-01-14', '15.01. – 14.01.'],
    ['2026-01-14', '2027-01-14', '14.01.2026 – 14.01.'],
  ])('%s bis %s, angesehen 2027: %s', (from, to, text) => {
    expect(formatDayRange(from, to, '2027-01-04')).toBe(text);
  });

  it('setzt auf Wunsch den Wochentag vor jeden Tag', () => {
    const names = new Map([
      ['2027-01-14', 'Thu'],
      ['2027-01-16', 'Sat'],
      ['2026-12-28', 'Mon'],
      ['2026-12-30', 'Wed'],
    ]);
    const text = (from: string, to: string) =>
      formatDayRange(from, to, '2027-01-04', (day) => names.get(day) ?? '?');
    expect(text('2027-01-14', '2027-01-16')).toBe('Thu 14.01. – Sat 16.01.');
    expect(text('2027-01-14', '2027-01-14')).toBe('Thu 14.01.');
    expect(text('2026-12-28', '2026-12-30')).toBe('Mon 28.12. – Wed 30.12.2026');
    expect(text('2026-12-28', '2027-01-16')).toBe('Mon 28.12. – Sat 16.01.');
  });

  it('stimmt auch nach Mitternacht am 31.12.', () => {
    expect(formatDayRange('2026-12-28', '2027-01-24', '2026-12-31')).toBe('28.12. – 24.01.2027');
    expect(formatDayRange('2026-12-28', '2027-01-24', '2027-01-01')).toBe('28.12. – 24.01.');
  });
});
