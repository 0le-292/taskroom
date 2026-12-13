import { describe, expect, it } from 'vitest';

import type { Task } from './tasks';
import { doneListOf, inboxOf, patchTask, placeOf, trashOf, withTask } from './workset';

const now = new Date('2026-12-13T12:00:00Z');

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-01 10:00:00.000Z',
    updated: '2026-12-01 10:00:00.000Z',
    ...fields,
  };
}

describe('placeOf: wohin eine Task gehört', () => {
  it('offen und verfügbar → Inbox', () => {
    expect(placeOf(task('a'), now)).toBe('inbox');
  });

  it('offen, aber geplant/wartend/zurückgestellt → nirgends in M1 (ADR 0003)', () => {
    expect(placeOf(task('a', { availability: 'waiting' }), now)).toBe('none');
  });

  it('erledigt in den letzten 7 Tagen → Done list', () => {
    const done = task('a', { status: 'done', completed_at: '2026-12-07 12:00:01.000Z' });
    expect(placeOf(done, now)).toBe('done');
  });

  it('erledigt vor mehr als 7 Tagen → nicht mehr in der Done list', () => {
    const old = task('a', { status: 'done', completed_at: '2026-12-06 11:59:59.000Z' });
    expect(placeOf(old, now)).toBe('none');
  });

  it('im Trash → Trash, egal ob offen oder erledigt', () => {
    expect(placeOf(task('a', { deleted_at: '2026-12-13 08:00:00.000Z' }), now)).toBe('trash');
    expect(
      placeOf(
        task('b', {
          status: 'done',
          completed_at: '2026-12-12 08:00:00.000Z',
          deleted_at: '2026-12-13 08:00:00.000Z',
        }),
        now,
      ),
    ).toBe('trash');
  });
});

describe('Listen und Reihenfolge', () => {
  const tasks = [
    task('alt', { created: '2026-12-01 10:00:00.000Z' }),
    task('neu', { created: '2026-12-12 10:00:00.000Z' }),
    task('erledigt-frueh', { status: 'done', completed_at: '2026-12-10 10:00:00.000Z' }),
    task('erledigt-spaet', { status: 'done', completed_at: '2026-12-12 10:00:00.000Z' }),
    task('trash-frueh', { deleted_at: '2026-12-10 10:00:00.000Z' }),
    task('trash-spaet', { deleted_at: '2026-12-12 10:00:00.000Z' }),
  ];

  it('Inbox: neueste Task oben', () => {
    expect(inboxOf(tasks, now).map((t) => t.id)).toEqual(['neu', 'alt']);
  });

  it('Done list: zuletzt erledigte oben', () => {
    expect(doneListOf(tasks, now).map((t) => t.id)).toEqual(['erledigt-spaet', 'erledigt-frueh']);
  });

  it('Trash: zuletzt gelöschte oben', () => {
    expect(trashOf(tasks).map((t) => t.id)).toEqual(['trash-spaet', 'trash-frueh']);
  });
});

describe('Restore bringt eine Task an ihren alten Ort', () => {
  it('offen → Inbox, erledigt → Done list', () => {
    const openInTrash = task('offen', { deleted_at: '2026-12-13 08:00:00.000Z' });
    const doneInTrash = task('erledigt', {
      status: 'done',
      completed_at: '2026-12-12 08:00:00.000Z',
      deleted_at: '2026-12-13 08:00:00.000Z',
    });
    let tasks = [openInTrash, doneInTrash];

    tasks = patchTask(tasks, 'offen', { deleted_at: '' });
    tasks = patchTask(tasks, 'erledigt', { deleted_at: '' });

    expect(inboxOf(tasks, now).map((t) => t.id)).toEqual(['offen']);
    expect(doneListOf(tasks, now).map((t) => t.id)).toEqual(['erledigt']);
    expect(trashOf(tasks)).toEqual([]);
  });
});

describe('Änderungen treffen genau eine Task', () => {
  it('Undo-Testfall: A erledigen, B umbenennen, Antwort zu A, Undo an A → B behält den Titel', () => {
    let tasks = [task('A'), task('B')];

    // A erledigen (sofort sichtbar), dann B umbenennen.
    tasks = patchTask(tasks, 'A', { status: 'done', completed_at: '2026-12-13 12:00:00.000Z' });
    tasks = patchTask(tasks, 'B', { title: 'B neu' });
    // Die Antwort des Servers zu A kommt erst jetzt; sie kennt nur A.
    tasks = withTask(
      tasks,
      task('A', { status: 'done', completed_at: '2026-12-13 12:00:00.500Z' }),
    );
    // Undo an A.
    tasks = patchTask(tasks, 'A', { status: 'open', completed_at: '' });

    expect(tasks.find((t) => t.id === 'A')?.status).toBe('open');
    expect(tasks.find((t) => t.id === 'B')?.title).toBe('B neu');
    expect(
      inboxOf(tasks, now)
        .map((t) => t.id)
        .sort(),
    ).toEqual(['A', 'B']);
  });

  it('withTask fügt eine unbekannte Task hinzu und ersetzt eine bekannte', () => {
    const added = withTask([task('A')], task('B'));
    expect(added.map((t) => t.id)).toEqual(['A', 'B']);

    const replaced = withTask(added, task('A', { title: 'neu' }));
    expect(replaced.map((t) => t.title)).toEqual(['neu', 'B']);
  });

  it('patchTask an einer unbekannten Task ändert nichts', () => {
    const tasks = [task('A')];
    expect(patchTask(tasks, 'X', { title: 'egal' })).toBe(tasks);
  });
});
