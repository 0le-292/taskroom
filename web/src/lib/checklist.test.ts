import { describe, expect, it } from 'vitest';

import {
  checklistOf,
  checklistProgress,
  hasNote,
  isInProgress,
  positionForReorder,
  progressUpdatesOf,
  rowProgress,
  type ChecklistItem,
  type ProgressUpdate,
} from './checklist';
import type { Task } from './tasks';

// Vorgabe M3 (Issue #27): Checklist, In progress, Progress updates und Note in der App.

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: id,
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

function item(id: string, taskId: string, position: number, fields: Partial<ChecklistItem> = {}) {
  return {
    id,
    owner: 'u1',
    task: taskId,
    title: id,
    done: false,
    position,
    created: '2026-12-16 10:00:00.000Z',
    updated: '2026-12-16 10:00:00.000Z',
    ...fields,
  } satisfies ChecklistItem;
}

function update(id: string, taskId: string, writtenAt: string): ProgressUpdate {
  return {
    id,
    owner: 'u1',
    task: taskId,
    text: id,
    written_at: writtenAt,
    created: writtenAt,
    updated: writtenAt,
  };
}

const ids = (list: readonly { id: string }[]) => list.map((entry) => entry.id);

describe('checklistOf: Punkte einer Task in ihrer Reihenfolge', () => {
  it('nur die Punkte dieser Task, nach position aufsteigend', () => {
    const all = [item('c', 't1', 3), item('x', 't2', 1), item('a', 't1', 1), item('b', 't1', 1.5)];
    expect(ids(checklistOf(all, 't1'))).toEqual(['a', 'b', 'c']);
    expect(ids(checklistOf(all, 't2'))).toEqual(['x']);
    expect(checklistOf(all, 't3')).toEqual([]);
  });

  it('gleiche position: der früher angelegte zuerst, dann nach id', () => {
    const all = [
      item('b', 't1', 2, { created: '2026-12-16 10:00:02.000Z' }),
      item('z', 't1', 2, { created: '2026-12-16 10:00:01.000Z' }),
      item('a', 't1', 2, { created: '2026-12-16 10:00:02.000Z' }),
    ];
    expect(ids(checklistOf(all, 't1'))).toEqual(['z', 'a', 'b']);
  });

  it('verändert die übergebene Liste nicht', () => {
    const all = [item('b', 't1', 2), item('a', 't1', 1)];
    checklistOf(all, 't1');
    expect(ids(all)).toEqual(['b', 'a']);
  });
});

describe('checklistProgress und rowProgress: „2/5“', () => {
  const all = [
    item('a', 't1', 1, { done: true }),
    item('b', 't1', 2),
    item('c', 't1', 3, { done: true }),
    item('d', 't1', 4),
    item('e', 't1', 5),
    item('x', 't2', 1, { done: true }),
  ];

  it('zählt erledigte und alle Punkte nur dieser Task', () => {
    expect(checklistProgress(all, 't1')).toEqual({ done: 2, total: 5 });
    expect(checklistProgress(all, 't2')).toEqual({ done: 1, total: 1 });
    expect(checklistProgress(all, 't3')).toEqual({ done: 0, total: 0 });
  });

  it('in der Zeile nur an offenen Tasks mit Checklist, auch waiting und snoozed', () => {
    expect(rowProgress(task('t1'), all)).toEqual({ done: 2, total: 5 });
    expect(rowProgress(task('t1', { availability: 'waiting' }), all)).toEqual({
      done: 2,
      total: 5,
    });
    expect(
      rowProgress(task('t1', { availability: 'snoozed', snooze_date: '2026-12-20' }), all),
    ).toEqual({ done: 2, total: 5 });
    expect(rowProgress(task('t3'), all)).toBeNull();
    expect(
      rowProgress(task('t1', { status: 'done', completed_at: '2026-12-16 10:00:00.000Z' }), all),
    ).toBeNull();
  });

  it('„0/3“, solange nichts abgehakt ist', () => {
    const fresh = [item('a', 't1', 1), item('b', 't1', 2), item('c', 't1', 3)];
    expect(rowProgress(task('t1'), fresh)).toEqual({ done: 0, total: 3 });
  });
});

describe('isInProgress: abgeleitet aus der Checklist', () => {
  it('offen und mindestens ein Punkt abgehakt', () => {
    expect(isInProgress(task('t1'), [item('a', 't1', 1, { done: true }), item('b', 't1', 2)])).toBe(
      true,
    );
  });

  it('nichts abgehakt oder keine Checklist: nicht In progress', () => {
    expect(isInProgress(task('t1'), [item('a', 't1', 1), item('b', 't1', 2)])).toBe(false);
    expect(isInProgress(task('t1'), [])).toBe(false);
  });

  it('alle abgehakt: bleibt offen und In progress, bis man selbst erledigt', () => {
    const all = [item('a', 't1', 1, { done: true }), item('b', 't1', 2, { done: true })];
    expect(isInProgress(task('t1'), all)).toBe(true);
  });

  it('erledigte Tasks sind nie In progress', () => {
    const done = task('t1', { status: 'done', completed_at: '2026-12-16 10:00:00.000Z' });
    expect(isInProgress(done, [item('a', 't1', 1, { done: true })])).toBe(false);
  });

  it('nur die Punkte dieser Task zählen, Note zählt nicht', () => {
    const foreign = [item('x', 't2', 1, { done: true })];
    expect(isInProgress(task('t1', { note: 'Schon angefangen' }), foreign)).toBe(false);
  });
});

describe('positionForReorder: Umsortieren am PC', () => {
  const list = [item('a', 't1', 1), item('b', 't1', 2), item('c', 't1', 3)];

  it('an den Anfang: vor den ersten', () => {
    expect(positionForReorder(list, 2, 0)).toBe(0);
  });

  it('ans Ende: hinter den letzten', () => {
    expect(positionForReorder(list, 0, 2)).toBe(4);
  });

  it('dazwischen: genau in die Mitte der neuen Nachbarn', () => {
    // c zwischen a und b
    expect(positionForReorder(list, 2, 1)).toBe(1.5);
    // a zwischen b und c
    expect(positionForReorder(list, 0, 1)).toBe(2.5);
  });

  it('unverändert an derselben Stelle', () => {
    expect(positionForReorder(list, 1, 1)).toBe(2);
  });

  it('auch mit krummen Positionen nach früherem Umsortieren', () => {
    const moved = [
      item('a', 't1', 1),
      item('c', 't1', 1.5),
      item('b', 't1', 2),
      item('d', 't1', 7),
    ];
    // d zwischen a und c
    expect(positionForReorder(moved, 3, 1)).toBe(1.25);
  });
});

describe('progressUpdatesOf: neueste oben', () => {
  it('nur diese Task, nach written_at absteigend, bei Gleichstand nach id absteigend', () => {
    const all = [
      update('a', 't1', '2026-12-14 09:00:00.000Z'),
      update('b', 't1', '2026-12-16 09:00:00.000Z'),
      update('x', 't2', '2026-12-17 09:00:00.000Z'),
      update('c', 't1', '2026-12-16 09:00:00.000Z'),
    ];
    expect(ids(progressUpdatesOf(all, 't1'))).toEqual(['c', 'b', 'a']);
    expect(ids(progressUpdatesOf(all, 't2'))).toEqual(['x']);
  });
});

describe('hasNote: leere Task bleibt leer', () => {
  it('nur eine Note mit Inhalt erscheint', () => {
    expect(hasNote(task('t1', { note: 'Neue Adresse' }))).toBe(true);
    expect(hasNote(task('t1', { note: '' }))).toBe(false);
    expect(hasNote(task('t1', { note: '  \n\t\n ' }))).toBe(false);
  });
});

it('sortiert bei Gleichstand nach ID wie die Datenbank, unabhängig von der Sprache', () => {
  const sameTime = '2026-12-16 10:00:00.000Z';
  const keys = ['aa', 'ab', 'Z'];
  const items = keys.map((id) => item(id, 't1', 1));
  const updates = keys.map((id) => update(id, 't1', sameTime));
  expect(ids(checklistOf(items, 't1'))).toEqual(['Z', 'aa', 'ab']);
  expect(ids(progressUpdatesOf(updates, 't1'))).toEqual(['ab', 'aa', 'Z']);
});
