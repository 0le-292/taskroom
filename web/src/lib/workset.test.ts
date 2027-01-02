import { describe, expect, it } from 'vitest';

import type { Task } from './tasks';
import {
  byArea,
  doneListOf,
  inboxOf,
  patchTask,
  placeOf,
  projectViewOf,
  showsTodayMark,
  snoozedOf,
  trashOf,
  waitingOf,
  withAllDone,
  withTask,
} from './workset';

const now = new Date('2026-12-13T12:00:00Z');

function task(id: string, fields: Partial<Task> = {}): Task {
  const created = fields.created ?? '2026-12-01 10:00:00.000Z';
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    // Neu erfasst: in die Inbox gekommen beim Anlegen (server/m2_availability_test.go).
    inbox_at: created,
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
    created,
    updated: created,
    ...fields,
  };
}

describe('placeOf: wohin eine Task gehört', () => {
  it('offen und verfügbar → Inbox', () => {
    expect(placeOf(task('a'), now)).toBe('inbox');
  });

  it('offen und wartend → Waiting, offen und zurückgestellt → Snoozed (Spec M2)', () => {
    expect(placeOf(task('a', { availability: 'waiting' }), now)).toBe('waiting');
    expect(placeOf(task('b', { availability: 'snoozed', snooze_date: '2026-12-15' }), now)).toBe(
      'snoozed',
    );
  });

  it('Status und Trash gehen vor Availability (ADR 0003)', () => {
    const doneWaiting = task('a', {
      availability: 'waiting',
      status: 'done',
      completed_at: '2026-12-12 08:00:00.000Z',
    });
    expect(placeOf(doneWaiting, now)).toBe('done');
    const trashedSnoozed = task('b', {
      availability: 'snoozed',
      snooze_date: '2026-12-15',
      deleted_at: '2026-12-13 08:00:00.000Z',
    });
    expect(placeOf(trashedSnoozed, now)).toBe('trash');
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

  it('Inbox: zuletzt in die Inbox gekommen oben (hier neu erfasst)', () => {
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

// Vorgabe M2 (Issue #7): Gruppen, Area filter, Project view und Today mark.

describe('Inbox: zuletzt in die Inbox gekommen steht oben (Spec M2, User Story 14)', () => {
  it('sortiert nach inbox_at, nicht nach dem Anlegen', () => {
    const tasks = [
      // Vor langer Zeit erfasst, eben von Hand aus Waiting zurückgeholt.
      task('zurueckgeholt', {
        created: '2026-11-01 10:00:00.000Z',
        inbox_at: '2026-12-13 11:00:00.000Z',
      }),
      // Heute Nacht von selbst zurückgekehrt (Mitternacht Berlin).
      task('zurueckgekehrt', {
        created: '2026-11-02 10:00:00.000Z',
        inbox_at: '2026-12-12 23:00:00.000Z',
      }),
      task('neu-erfasst', { created: '2026-12-13 11:30:00.000Z' }),
      task('alt', { created: '2026-12-05 10:00:00.000Z' }),
    ];
    expect(inboxOf(tasks, now).map((t) => t.id)).toEqual([
      'neu-erfasst',
      'zurueckgeholt',
      'zurueckgekehrt',
      'alt',
    ]);
  });

  it('wartende und zurückgestellte Tasks stehen nicht in der Inbox', () => {
    const tasks = [
      task('frei'),
      task('wartet', { availability: 'waiting' }),
      task('spaeter', { availability: 'snoozed', snooze_date: '2026-12-20' }),
    ];
    expect(inboxOf(tasks, now).map((t) => t.id)).toEqual(['frei']);
  });
});

describe('Gruppen Waiting und Snoozed (Spec M2, User Stories 11 und 13)', () => {
  const tasks = [
    task('frei'),
    task('wartet', { availability: 'waiting' }),
    task('wartet-erledigt', {
      availability: 'waiting',
      status: 'done',
      completed_at: '2026-12-12 08:00:00.000Z',
    }),
    task('wartet-trash', { availability: 'waiting', deleted_at: '2026-12-12 08:00:00.000Z' }),
    task('spaeter', { availability: 'snoozed', snooze_date: '2026-12-20' }),
    task('morgen', { availability: 'snoozed', snooze_date: '2026-12-14' }),
    task('snoozed-trash', {
      availability: 'snoozed',
      snooze_date: '2026-12-14',
      deleted_at: '2026-12-12 08:00:00.000Z',
    }),
  ];

  it('Waiting: nur offene wartende Tasks außerhalb des Trash', () => {
    expect(waitingOf(tasks).map((t) => t.id)).toEqual(['wartet']);
  });

  it('Snoozed: nur offene zurückgestellte außerhalb des Trash, nächster Rückkehrtag oben', () => {
    expect(snoozedOf(tasks).map((t) => t.id)).toEqual(['morgen', 'spaeter']);
  });
});

describe('Area filter (Spec M2, User Stories 9 und 10)', () => {
  const tasks = [
    task('arbeit', { area: 'work' }),
    task('privat', { area: 'personal' }),
    task('vorhaben', { area: 'side_projects' }),
    task('ohne'),
  ];

  it('All zeigt alles, auch Tasks ohne Area', () => {
    expect(byArea(tasks, 'all').map((t) => t.id)).toEqual(['arbeit', 'privat', 'vorhaben', 'ohne']);
  });

  it('eine Area zeigt nur ihre Tasks; Tasks ohne Area nur unter All', () => {
    expect(byArea(tasks, 'work').map((t) => t.id)).toEqual(['arbeit']);
    expect(byArea(tasks, 'personal').map((t) => t.id)).toEqual(['privat']);
    expect(byArea(tasks, 'side_projects').map((t) => t.id)).toEqual(['vorhaben']);
  });

  it('wirkt auf Inbox, Waiting, Snoozed und Done list gleich', () => {
    const mixed = [
      task('inbox-arbeit', { area: 'work' }),
      task('inbox-privat', { area: 'personal' }),
      task('wartet-arbeit', { area: 'work', availability: 'waiting' }),
      task('wartet-ohne', { availability: 'waiting' }),
      task('spaeter-privat', {
        area: 'personal',
        availability: 'snoozed',
        snooze_date: '2026-12-20',
      }),
      task('erledigt-arbeit', {
        area: 'work',
        status: 'done',
        completed_at: '2026-12-12 08:00:00.000Z',
      }),
    ];
    const work = byArea(mixed, 'work');
    expect(inboxOf(work, now).map((t) => t.id)).toEqual(['inbox-arbeit']);
    expect(waitingOf(work).map((t) => t.id)).toEqual(['wartet-arbeit']);
    expect(snoozedOf(work)).toEqual([]);
    expect(doneListOf(work, now).map((t) => t.id)).toEqual(['erledigt-arbeit']);
  });
});

describe('Project view (Spec M2, User Story 7)', () => {
  it('alle offenen Tasks des Project, auch wartende und zurückgestellte', () => {
    const tasks = [
      task('frei', { project: 'p1', area: 'work' }),
      task('wartet', { project: 'p1', area: 'work', availability: 'waiting' }),
      task('spaeter', {
        project: 'p1',
        area: 'work',
        availability: 'snoozed',
        snooze_date: '2026-12-20',
      }),
      task('erledigt', {
        project: 'p1',
        area: 'work',
        status: 'done',
        completed_at: '2026-12-12 08:00:00.000Z',
      }),
      task('trash', { project: 'p1', area: 'work', deleted_at: '2026-12-12 08:00:00.000Z' }),
      task('anderes', { project: 'p2', area: 'work' }),
      task('ohne', { area: 'work' }),
    ];
    expect(
      projectViewOf(tasks, 'p1')
        .map((t) => t.id)
        .sort(),
    ).toEqual(['frei', 'spaeter', 'wartet']);
  });
});

describe('Today mark an der Zeile (Spec M2, User Stories 17 bis 19)', () => {
  const marked = { today_mark: '2026-12-13' };

  it('offene, verfügbare, markierte Task zeigt den Stern', () => {
    expect(showsTodayMark(task('a', marked))).toBe(true);
  });

  it('ohne Markierung kein Stern', () => {
    expect(showsTodayMark(task('a'))).toBe(false);
  });

  it('erledigte Tasks zeigen keinen Stern, auch wenn er gespeichert ist (für Undo)', () => {
    const done = task('a', { ...marked, status: 'done', completed_at: '2026-12-13 11:00:00.000Z' });
    expect(showsTodayMark(done)).toBe(false);
  });

  it('wartende, zurückgestellte und gelöschte Tasks zeigen keinen Stern', () => {
    expect(showsTodayMark(task('a', { ...marked, availability: 'waiting' }))).toBe(false);
    expect(
      showsTodayMark(task('b', { ...marked, availability: 'snoozed', snooze_date: '2026-12-20' })),
    ).toBe(false);
    expect(showsTodayMark(task('c', { ...marked, deleted_at: '2026-12-13 11:00:00.000Z' }))).toBe(
      false,
    );
  });
});

it('ergänzt länger erledigte Tasks, jede einmal und in der Fassung des Workset (#155)', () => {
  const old = task('a', { status: 'done', title: 'alt' });
  const reopened = task('a', { title: 'neu' });
  const longDone = task('b', { status: 'done' });
  const open = task('c');
  expect(withAllDone([reopened, open], [old, longDone])).toEqual([reopened, longDone, open]);
  expect(withAllDone([open], undefined)).toEqual([open]);
});
