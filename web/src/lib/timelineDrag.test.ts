import { describe, expect, it } from 'vitest';

import { at, task, tool } from './m10.fixtures';
import {
  calendarWeeksOf,
  calendarWithDragged,
  draggedDays,
  periodOf,
  timelineTasksOf,
  withPeriods,
  type Period,
  type PlannedTask,
  type TimelineData,
} from './timeline';

// What dragging makes of a Period, and how the view shows days the server does not know yet (Spec M10, stories 8 and 9).

const days = (starts_on: string, ends_on = starts_on) => ({ starts_on, ends_on });
const planned = days('2027-01-04', '2027-01-06');

describe('draggedDays', () => {
  it('moves the whole period by the distance, wherever it was taken', () => {
    const grab = { kind: 'move', days: planned } as const;
    expect(draggedDays(grab, '2027-01-05', '2027-01-08')).toEqual(days('2027-01-07', '2027-01-09'));
    expect(draggedDays(grab, '2027-01-06', '2026-12-31')).toEqual(days('2026-12-29', '2026-12-31'));
    expect(draggedDays(grab, '2027-01-05', '2027-01-05')).toEqual(planned);
  });

  it('moves one end and never past the other', () => {
    const start = { kind: 'start', days: planned } as const;
    expect(draggedDays(start, '2027-01-04', '2027-01-01')).toEqual(
      days('2027-01-01', '2027-01-06'),
    );
    expect(draggedDays(start, '2027-01-04', '2027-01-09')).toEqual(days('2027-01-06'));
    const end = { kind: 'end', days: planned } as const;
    expect(draggedDays(end, '2027-01-06', '2027-03-28')).toEqual(days('2027-01-04', '2027-03-28'));
    expect(draggedDays(end, '2027-01-06', '2027-01-01')).toEqual(days('2027-01-04'));
  });

  it('plans the days crossed in either direction, or the one day it is put on', () => {
    expect(draggedDays({ kind: 'across' }, '2027-01-04', '2027-01-06')).toEqual(planned);
    expect(draggedDays({ kind: 'across' }, '2027-01-06', '2027-01-04')).toEqual(planned);
    expect(draggedDays({ kind: 'across' }, '2027-01-06', '2027-01-06')).toEqual(days('2027-01-06'));
    expect(draggedDays({ kind: 'place' }, undefined, '2027-01-06')).toEqual(days('2027-01-06'));
  });

  it('keeps the length across the change to summer time', () => {
    expect(
      draggedDays(
        { kind: 'move', days: days('2027-03-26', '2027-03-27') },
        '2027-03-26',
        '2027-03-28',
      ),
    ).toEqual(days('2027-03-28', '2027-03-29'));
  });
});

describe('withPeriods', () => {
  const saved: Period = {
    id: 'x',
    owner: 'u1',
    timeline: 't1',
    task: 'a',
    ...planned,
    created: at(1),
    updated: at(1),
  };
  const data: TimelineData = { timelines: [tool('t1')], periods: [saved] };
  const [a, b] = [task('a', 1), task('b', 2)];

  it('shows other days for one task and leaves the data alone', () => {
    const next = withPeriods(data, 't1', new Map([['a', days('2027-02-01')]]));
    expect(periodOf(next, a)).toMatchObject({ id: 'x', ...days('2027-02-01') });
    expect(periodOf(data, a)).toBe(saved);
    expect(withPeriods(data, 't1', new Map())).toBe(data);
  });

  it('plans a task for the first time and takes the days away again', () => {
    const next = withPeriods(
      data,
      't1',
      new Map([
        ['a', days('')],
        ['b', days('2027-02-01')],
      ]),
    );
    const shown = timelineTasksOf(next, [a, b], [], 't1');
    expect(shown.planned.map(({ task: { id } }) => id)).toEqual(['b']);
    expect(shown.unplanned.map(({ id }) => id)).toEqual(['a']);
  });
});

describe('calendarWithDragged', () => {
  const planOf = (id: string, starts_on: string, ends_on = starts_on): PlannedTask => ({
    task: task(id),
    period: {
      id,
      owner: 'u1',
      timeline: 't1',
      task: id,
      starts_on,
      ends_on,
      created: '',
      updated: '',
    },
    tone: 'strong',
    endsAfterDue: false,
    startsBefore: null,
  });
  const rows = (weeks: ReturnType<typeof calendarWeeksOf>, week: number) =>
    Object.fromEntries(
      weeks[week]!.bars.map(({ planned: entry, row, from, to }) => [
        entry.task.id,
        [row, from, to],
      ]),
    );
  const a = planOf('a', '2027-01-04', '2027-01-05');
  const b = planOf('b', '2027-01-05', '2027-01-06');
  const settled = calendarWeeksOf([a, b], '2027-01-04');

  it('leaves the other bars in their rows, where sorting anew would move them', () => {
    expect(rows(settled, 0)).toEqual({ a: [0, 0, 1], b: [1, 1, 2] });
    const moved = calendarWithDragged(settled, planOf('a', '2027-01-06', '2027-01-07'));
    expect(rows(moved, 0)).toEqual({ b: [1, 1, 2], a: [0, 2, 3] });
  });

  it('puts the dragged bar into the first free row of each week it touches', () => {
    const long = calendarWithDragged(settled, planOf('new', '2027-01-05', '2027-01-12'));
    expect(rows(long, 0)).toMatchObject({ new: [2, 1, 6] });
    expect(rows(long, 1)).toEqual({ new: [0, 0, 1] });
    expect(rows(calendarWithDragged(settled, planOf('a', '2026-12-01')), 0)).toEqual({
      b: [1, 1, 2],
    });
  });
});
