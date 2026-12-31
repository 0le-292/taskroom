import { describe, expect, it } from 'vitest';

import { nextRows, restingRows, type ListRow, type OwnChange } from './listRows';
import type { Task } from './tasks';

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    inbox_at: '',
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
    created: '',
    updated: '',
    ...fields,
  };
}

const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => task(id)) as [Task, Task, Task, Task];
const show = (rows: readonly ListRow[]): string[] =>
  rows.map((row) => (row.phase === 'resting' ? row.task.id : `${row.task.id}:${row.phase}`));
const own =
  (changes: Record<string, OwnChange>) =>
  (id: string): OwnChange | undefined =>
    changes[id];
const foreign = own({});

describe('nextRows', () => {
  it('bewegt beim ersten Zeigen nichts', () => {
    expect(show(restingRows([a, b]))).toEqual(['a', 'b']);
  });

  it('gibt ohne Änderung denselben Stand zurück', () => {
    const rows = restingRows([a, b]);
    expect(nextRows(rows, [a, b], foreign)).toBe(rows);
  });

  it('übernimmt Änderungen von einem anderen Gerät ohne Bewegung', () => {
    expect(show(nextRows(restingRows([a, b]), [c, b], foreign))).toEqual(['c', 'b']);
  });

  it('hält eine selbst abgehakte Task bis zum Ende der Bewegung an ihrer Stelle', () => {
    const rows = nextRows(restingRows([a, b, c]), [a, c], own({ b: 'complete' }));
    expect(show(rows)).toEqual(['a', 'b:completing', 'c']);
  });

  it('hält mehrere direkt nacheinander abgehakte Tasks an ihrer Stelle', () => {
    let rows = restingRows([a, b, c, d]);
    rows = nextRows(rows, [b, c, d], own({ a: 'complete' }));
    rows = nextRows(rows, [c, d], own({ a: 'complete', b: 'complete' }));
    rows = nextRows(rows, [c], own({ b: 'complete', d: 'complete' }));
    expect(show(rows)).toEqual(['a:completing', 'b:completing', 'c', 'd:completing']);
  });

  it('zeigt beim Abhaken nur an offenen Tasks den Haken', () => {
    const done = task('a', { status: 'done' });
    expect(show(nextRows(restingRows([done]), [], own({ a: 'other' })))).toEqual(['a:leaving']);
    expect(show(nextRows(restingRows([a]), [], own({ a: 'other' })))).toEqual(['a:leaving']);
  });

  it('macht aus einer gehenden Task nach Undo wieder genau eine, an der Stelle aus der Liste', () => {
    const leaving = nextRows(restingRows([a, b]), [b], own({ a: 'complete' }));
    expect(show(nextRows(leaving, [a, b], own({ a: 'other' })))).toEqual(['a:returning', 'b']);
    expect(show(nextRows(leaving, [b, a], foreign))).toEqual(['b', 'a']);
  });

  it('bewegt neue eigene Tasks', () => {
    const rows = nextRows(restingRows([a]), [b, a], own({ b: 'other' }));
    expect(show(rows)).toEqual(['b:entering', 'a']);
  });

  it('behält eine laufende Bewegung, wenn sich etwas anderes ändert', () => {
    const rows = nextRows(restingRows([a]), [b, a], own({ b: 'other' }));
    const renamed = task('b', { title: 'neu' });
    const next = nextRows(rows, [renamed, a], foreign);
    expect(show(next)).toEqual(['b:entering', 'a']);
    expect(next[0]?.task).toBe(renamed);
  });

  it('zeichnet den Haken, wenn die Task in der Liste stehen bleibt (Suche)', () => {
    const done = task('a', { status: 'done' });
    expect(show(nextRows(restingRows([a]), [done], own({ a: 'complete' })))).toEqual(['a:ticked']);
    expect(show(nextRows(restingRows([a]), [done], foreign))).toEqual(['a']);
  });
});
