import { describe, expect, it } from 'vitest';

import {
  blockedLabel,
  blockerChoicesOf,
  blocksDueLabel,
  isBlocked,
  removedByMove,
  openGroupsOf,
  projectStepsOf,
  type BlockedBy,
} from './blockers';
import type { Task } from './tasks';
import { canMarkToday, projectViewOf, showsTodayMark } from './workset';

// Vorgabe M5 (Issue #52): Blocked in der App ableiten (Spec M5, Stories 2, 5 bis 17).

const now = new Date('2026-12-23T12:00:00Z');
const today = '2026-12-23';
const yesterday = '2026-12-22';
const tomorrow = '2026-12-24';

const waiting: Partial<Task> = { availability: 'waiting' };
const snoozed: Partial<Task> = { availability: 'snoozed', snooze_date: '2027-01-04' };
const done: Partial<Task> = { status: 'done', completed_at: '2026-12-22 08:00:00.000Z' };
const trashed: Partial<Task> = { deleted_at: '2026-12-22 08:00:00.000Z' };

/** Eine Task im Project p1. `day` ist der Tag im Dezember, an dem sie angelegt wurde. */
function task(id: string, day = 1, fields: Partial<Task> = {}): Task {
  const created = `2026-12-${String(day).padStart(2, '0')} 10:00:00.000Z`;
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    area: 'side_projects',
    project: 'p1',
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

/** `blocked` wird von `blocker` aufgehalten. `minute` ordnet die Verbindungen nach dem Anlegen. */
function pair(blocked: string, blocker: string, minute = 0): BlockedBy {
  return {
    id: `${blocked}<${blocker}`,
    owner: 'u1',
    task: blocked,
    blocker,
    created: `2026-12-20 10:${String(minute).padStart(2, '0')}:00.000Z`,
  };
}

const ids = (tasks: readonly Task[]) => tasks.map((t) => t.id);

/** Sucht eine Task heraus; fehlt sie, ist der Test falsch aufgebaut. */
function find(tasks: readonly Task[], id: string): Task {
  const found = tasks.find((t) => t.id === id);
  if (found === undefined) throw new Error(`Task ${id} fehlt im Test`);
  return found;
}

/** Das Beispielprojekt „Werkstatt einrichten“ der Spec, in der Reihenfolge des Anlegens. */
const workshop = [
  task('Grundriss ausmessen', 1),
  task('Boden streichen', 2),
  task('Inventarliste schreiben', 3),
  task('Zusage vom Elektriker', 4, waiting),
  task('Regale aussuchen', 5),
  task('Regale aufbauen', 6),
  task('Steckdosen prüfen', 7),
  task('Werkbank aufstellen', 8),
];
const workshopBlockedBy = [
  pair('Regale aussuchen', 'Grundriss ausmessen', 1),
  pair('Regale aufbauen', 'Regale aussuchen', 2),
  pair('Regale aufbauen', 'Boden streichen', 3),
  pair('Steckdosen prüfen', 'Zusage vom Elektriker', 4),
  pair('Werkbank aufstellen', 'Regale aufbauen', 5),
  pair('Werkbank aufstellen', 'Steckdosen prüfen', 6),
];

/** Das Beispielprojekt, einzelne Tasks geändert. */
function workshopWith(changes: Record<string, Partial<Task>>): Task[] {
  return workshop.map((t) => ({ ...t, ...changes[t.id] }));
}

describe('isBlocked: Pille Blocked', () => {
  const blockedWith = (blocker: Partial<Task>, own: Partial<Task> = {}) => {
    const tasks = [task('blocker', 1, blocker), task('task', 2, own)];
    return isBlocked(find(tasks, 'task'), tasks, [pair('task', 'blocker')]);
  };

  it('mit einem offenen Blocker, auch wenn dieser wartet oder zurückgestellt ist', () => {
    expect(blockedWith({})).toBe(true);
    expect(blockedWith(waiting)).toBe(true);
    expect(blockedWith(snoozed)).toBe(true);
  });

  it('nicht mit einem erledigten oder gelöschten Blocker', () => {
    expect(blockedWith(done)).toBe(false);
    expect(blockedWith(trashed)).toBe(false);
    expect(blockedWith({ ...done, ...trashed })).toBe(false);
  });

  it('Waiting und Snoozed gehen vor; erledigte und gelöschte Tasks sind nie Blocked', () => {
    expect(blockedWith({}, waiting)).toBe(false);
    expect(blockedWith({}, snoozed)).toBe(false);
    expect(blockedWith({}, done)).toBe(false);
    expect(blockedWith({}, trashed)).toBe(false);
  });

  it('ein offener unter mehreren Blockern genügt', () => {
    const tasks = [task('erledigt', 1, done), task('offen', 2), task('task', 3)];
    const blockedBy = [pair('task', 'erledigt', 1), pair('task', 'offen', 2)];
    expect(isBlocked(find(tasks, 'task'), tasks, blockedBy)).toBe(true);
  });

  it('der Blocker selbst und Tasks ohne Verbindung sind es nicht', () => {
    const tasks = [task('blocker', 1), task('task', 2), task('frei', 3)];
    expect(isBlocked(find(tasks, 'blocker'), tasks, [pair('task', 'blocker')])).toBe(false);
    expect(isBlocked(find(tasks, 'frei'), tasks, [pair('task', 'blocker')])).toBe(false);
  });

  it('ein Blocker außerhalb des Workset ist länger erledigt und blockiert nicht', () => {
    const tasks = [task('task')];
    expect(isBlocked(find(tasks, 'task'), tasks, [pair('task', 'lange erledigt')])).toBe(false);
  });

  it('auch an einem Treffer der Search, der nicht dasselbe Objekt ist wie im Workset', () => {
    const tasks = [task('blocker', 1), task('task', 2)];
    expect(isBlocked({ ...task('task', 2) }, tasks, [pair('task', 'blocker')])).toBe(true);
  });
});

describe('openGroupsOf: Inbox und Gruppen der Sidebar', () => {
  it('Beispielprojekt: genau die drei machbaren in der Inbox, zuletzt gekommen oben', () => {
    const groups = openGroupsOf(workshop, workshopBlockedBy, 'all');
    expect(ids(groups.inbox)).toEqual([
      'Inventarliste schreiben',
      'Boden streichen',
      'Grundriss ausmessen',
    ]);
    expect(ids(groups.blocked)).toEqual([
      'Regale aussuchen',
      'Regale aufbauen',
      'Steckdosen prüfen',
      'Werkbank aufstellen',
    ]);
    expect(ids(groups.waiting)).toEqual(['Zusage vom Elektriker']);
    expect(groups.snoozed).toEqual([]);
  });

  it('nach Complete des letzten Blockers oben in der Inbox, nach Undo wieder unter Blocked', () => {
    const freed = workshopWith({
      'Grundriss ausmessen': done,
      'Regale aussuchen': { inbox_at: '2026-12-23 11:59:00.000Z' },
    });
    const groups = openGroupsOf(freed, workshopBlockedBy, 'all');
    expect(ids(groups.inbox)).toEqual([
      'Regale aussuchen',
      'Inventarliste schreiben',
      'Boden streichen',
    ]);
    expect(ids(groups.blocked)).not.toContain('Regale aussuchen');

    const undone = freed.map((t) =>
      t.id === 'Grundriss ausmessen' ? { ...t, status: 'open' as const, completed_at: '' } : t,
    );
    const again = openGroupsOf(undone, workshopBlockedBy, 'all');
    expect(ids(again.inbox)).not.toContain('Regale aussuchen');
    expect(ids(again.blocked)).toContain('Regale aussuchen');
  });

  it('wartende und zurückgestellte blockierte Tasks stehen in ihrer bisherigen Gruppe', () => {
    const tasks = workshopWith({ 'Regale aufbauen': waiting, 'Werkbank aufstellen': snoozed });
    const groups = openGroupsOf(tasks, workshopBlockedBy, 'all');
    expect(ids(groups.waiting).sort()).toEqual(['Regale aufbauen', 'Zusage vom Elektriker']);
    expect(ids(groups.snoozed)).toEqual(['Werkbank aufstellen']);
    expect(ids(groups.blocked)).toEqual(['Regale aussuchen', 'Steckdosen prüfen']);
  });

  it('eine blockierte Task bleibt auch an ihrem Due date unter Blocked (Story 12)', () => {
    const tasks = workshopWith({ 'Regale aufbauen': { due_date: yesterday } });
    expect(ids(openGroupsOf(tasks, workshopBlockedBy, 'all').blocked)).toContain('Regale aufbauen');
  });

  it('Snoozed: nächster Rückkehrtag oben', () => {
    const tasks = [
      task('später', 1, snoozed),
      task('morgen', 2, { availability: 'snoozed', snooze_date: tomorrow }),
    ];
    expect(ids(openGroupsOf(tasks, [], 'all').snoozed)).toEqual(['morgen', 'später']);
  });

  it('der Area filter gilt für alle Gruppen, Tasks ohne Area nur unter All', () => {
    const tasks = [
      ...workshop,
      task('arbeit', 9, { area: 'work', project: 'p2' }),
      task('arbeit blockiert', 10, { area: 'work', project: 'p2' }),
      task('ohne Area', 11, { area: '', project: '' }),
    ];
    const blockedBy = [...workshopBlockedBy, pair('arbeit blockiert', 'arbeit')];

    const work = openGroupsOf(tasks, blockedBy, 'work');
    expect(ids(work.inbox)).toEqual(['arbeit']);
    expect(ids(work.blocked)).toEqual(['arbeit blockiert']);
    expect(work.waiting).toEqual([]);

    const side = openGroupsOf(tasks, blockedBy, 'side_projects');
    expect(ids(side.blocked)).toHaveLength(4);
    expect(ids(side.waiting)).toEqual(['Zusage vom Elektriker']);

    const all = openGroupsOf(tasks, blockedBy, 'all');
    expect(ids(all.inbox)).toContain('ohne Area');
    expect(ids(all.blocked)).toContain('arbeit blockiert');
  });

  /** Alle Mischungen aus Status, Availability und Trash, jede einmal frei und einmal blockiert. */
  const mixture = [{}, waiting, snoozed].flatMap((availability, i) =>
    [{}, done, trashed, { ...done, ...trashed }].flatMap((state, j) =>
      ['frei', 'blockiert'].map((kind) =>
        task(`${kind}-${i}-${j}`, 2, { ...availability, ...state }),
      ),
    ),
  );
  const mixedTasks = [task('blocker', 1), ...mixture];
  const mixedBlockedBy = mixture
    .filter((t) => t.id.startsWith('blockiert'))
    .map((t) => pair(t.id, 'blocker'));
  const openIds = ids(mixedTasks.filter((t) => t.status === 'open' && t.deleted_at === '')).sort();

  it.each([
    ['mit Verbindungen', mixedBlockedBy],
    ['noch nicht geladen oder Fehler', undefined],
    // Der Server verhindert Kreise. Käme doch einer an, darf keine Task fehlen und nichts hängen.
    ['mit einem Kreis', [...mixedBlockedBy, pair('blocker', 'blockiert-0-0')]],
  ])('jede offene Task steht in genau einer Gruppe: %s', (_, blockedBy) => {
    const groups = openGroupsOf(mixedTasks, blockedBy, 'all');
    const shown = [groups.inbox, groups.blocked, groups.waiting, groups.snoozed].flatMap(ids);
    expect(openIds).toHaveLength(7);
    expect(shown.sort()).toEqual(openIds);
  });

  it('Verbindungen nicht geladen oder Fehler: alle verfügbaren Tasks stehen in der Inbox', () => {
    const groups = openGroupsOf(workshop, undefined, 'all');
    expect(groups.blocked).toEqual([]);
    expect(ids(groups.inbox)).toHaveLength(7);
    expect(ids(groups.waiting)).toEqual(['Zusage vom Elektriker']);
  });
});

describe('projectStepsOf: Reihenfolge der offenen Schritte', () => {
  it('Beispielprojekt: machbare, Blocked, Waiting; je früher angelegt zuerst', () => {
    const expected = [
      'Grundriss ausmessen',
      'Boden streichen',
      'Inventarliste schreiben',
      'Regale aussuchen',
      'Regale aufbauen',
      'Steckdosen prüfen',
      'Werkbank aufstellen',
      'Zusage vom Elektriker',
    ];
    expect(ids(projectStepsOf(workshop, workshopBlockedBy, 'p1'))).toEqual(expected);
    // Die Reihenfolge, in der der Server liefert, spielt keine Rolle.
    expect(
      ids(projectStepsOf(workshop.toReversed(), workshopBlockedBy.toReversed(), 'p1')),
    ).toEqual(expected);
  });

  it('Snoozed steht ganz unten; erledigte, gelöschte und Tasks anderer Projects fehlen', () => {
    const tasks = [
      task('zurückgestellt', 1, snoozed),
      task('wartet', 2, waiting),
      task('blockiert', 3),
      task('machbar', 4),
      task('erledigt', 5, done),
      task('gelöscht', 6, trashed),
      task('anderes Project', 7, { project: 'p2' }),
      task('ohne Project', 8, { project: '' }),
    ];
    expect(ids(projectStepsOf(tasks, [pair('blockiert', 'machbar')], 'p1'))).toEqual([
      'machbar',
      'blockiert',
      'wartet',
      'zurückgestellt',
    ]);
  });

  it('eine blockierte steht nie über einer blockierten, die sie aufhält, auch wenn sie älter ist', () => {
    // Angelegt vom letzten Schritt zum ersten.
    const tasks = [
      task('Schritt 4', 1),
      task('Schritt 3', 2),
      task('Schritt 2', 3),
      task('Schritt 1', 4),
    ];
    const blockedBy = [
      pair('Schritt 4', 'Schritt 3'),
      pair('Schritt 3', 'Schritt 2'),
      pair('Schritt 2', 'Schritt 1'),
    ];
    const expected = ['Schritt 1', 'Schritt 2', 'Schritt 3', 'Schritt 4'];
    expect(ids(projectStepsOf(tasks, blockedBy, 'p1'))).toEqual(expected);
    expect(ids(openGroupsOf(tasks, blockedBy, 'all').blocked)).toEqual(expected.slice(1));
  });

  it('dafür rückt eine Task nur so weit nach unten wie nötig, die anderen behalten ihren Platz', () => {
    // B und C liegen dazwischen und haben mit A und D nichts zu tun.
    const tasks = [task('A', 1), task('B', 2), task('C', 3), task('D', 4), task('machbar', 5)];
    const blockedBy = [
      pair('A', 'D'),
      pair('B', 'machbar'),
      pair('C', 'machbar'),
      pair('D', 'machbar'),
    ];
    const expected = ['B', 'C', 'D', 'A'];
    for (const order of [tasks, tasks.toReversed()]) {
      expect(ids(projectStepsOf(order, blockedBy, 'p1'))).toEqual(['machbar', ...expected]);
      expect(ids(openGroupsOf(order, blockedBy, 'all').blocked)).toEqual(expected);
    }
  });

  it('auch unter Waiting und Snoozed gilt: früher angelegt zuerst', () => {
    const tasks = [
      task('zurückgestellt 2', 4, { availability: 'snoozed', snooze_date: tomorrow }),
      task('wartet 2', 2, waiting),
      task('zurückgestellt 1', 3, snoozed),
      task('wartet 1', 1, waiting),
    ];
    const expected = ['wartet 1', 'wartet 2', 'zurückgestellt 1', 'zurückgestellt 2'];
    expect(ids(projectStepsOf(tasks, [], 'p1'))).toEqual(expected);
  });

  it('eine blockierte hält auch über eine wartende oder zurückgestellte Task dazwischen auf', () => {
    for (const between of [waiting, snoozed]) {
      const tasks = [
        task('danach', 1),
        task('dazwischen', 2, between),
        task('davor', 3),
        task('machbar', 4),
      ];
      const blockedBy = [
        pair('danach', 'dazwischen'),
        pair('dazwischen', 'davor'),
        pair('davor', 'machbar'),
      ];
      expect(ids(projectStepsOf(tasks, blockedBy, 'p1'))).toEqual([
        'machbar',
        'davor',
        'danach',
        'dazwischen',
      ]);
    }
  });

  it('eine erledigte Task dazwischen hält nichts mehr auf: früher angelegt zuerst', () => {
    const tasks = [
      task('danach', 1),
      task('dazwischen', 2, done),
      task('davor', 3),
      task('machbar', 4),
    ];
    const blockedBy = [
      pair('danach', 'dazwischen'),
      pair('danach', 'machbar'),
      pair('dazwischen', 'davor'),
      pair('davor', 'machbar'),
    ];
    expect(ids(projectStepsOf(tasks, blockedBy, 'p1'))).toEqual(['machbar', 'danach', 'davor']);
  });

  it('ohne geladene Verbindungen und bei einem Kreis fehlt keine Task (Anzahl wie bisher)', () => {
    const looped = [...workshopBlockedBy, pair('Grundriss ausmessen', 'Werkbank aufstellen')];
    for (const blockedBy of [undefined, [], workshopBlockedBy, looped]) {
      expect(ids(projectStepsOf(workshop, blockedBy, 'p1')).sort()).toEqual(
        ids(projectViewOf(workshop, 'p1')).sort(),
      );
    }
  });
});

describe('blockedLabel: „Blocked by …“ in der Zeile', () => {
  const label = (
    id: string,
    tasks = workshop,
    blockedBy: BlockedBy[] | undefined = workshopBlockedBy,
  ) => blockedLabel(find(tasks, id), tasks, blockedBy);

  it('nennt den Blocker, bei mehreren offenen die Zahl der weiteren', () => {
    expect(label('Regale aussuchen')).toEqual({ title: 'Grundriss ausmessen', more: 0 });
    expect(label('Regale aufbauen')).toEqual({ title: 'Regale aussuchen', more: 1 });
  });

  it('nennt den, dessen Verbindung zuerst angelegt wurde, egal in welcher Reihenfolge sie kommen', () => {
    const blockedBy = [
      pair('Regale aufbauen', 'Regale aussuchen', 30),
      pair('Regale aufbauen', 'Boden streichen', 20),
      pair('Regale aufbauen', 'Inventarliste schreiben', 10),
    ];
    for (const order of [blockedBy, blockedBy.toReversed()]) {
      expect(label('Regale aufbauen', workshop, order)).toEqual({
        title: 'Inventarliste schreiben',
        more: 2,
      });
    }
  });

  it('erledigte, gelöschte und nicht geladene Blocker zählen nicht', () => {
    const tasks = workshopWith({ 'Regale aussuchen': done });
    expect(label('Regale aufbauen', tasks)).toEqual({ title: 'Boden streichen', more: 0 });
    const inTrash = workshopWith({ 'Boden streichen': trashed });
    expect(label('Regale aufbauen', inTrash)).toEqual({ title: 'Regale aussuchen', more: 0 });
    const blockedBy = [...workshopBlockedBy, pair('Regale aufbauen', 'lange erledigt')];
    expect(label('Regale aufbauen', workshop, blockedBy)).toEqual({
      title: 'Regale aussuchen',
      more: 1,
    });
  });

  it('nichts an Tasks, die nicht Blocked zeigen', () => {
    expect(label('Grundriss ausmessen')).toBeNull();
    for (const state of [waiting, snoozed, done, trashed]) {
      expect(label('Regale aufbauen', workshopWith({ 'Regale aufbauen': state }))).toBeNull();
    }
    expect(blockedLabel(find(workshop, 'Regale aufbauen'), workshop, undefined)).toBeNull();
  });
});

describe('blocksDueLabel: „blocks 1 due today“ und „blocks 1 overdue“', () => {
  const label = (
    id: string,
    tasks: Task[],
    blockedBy: BlockedBy[] | undefined = workshopBlockedBy,
  ) => blocksDueLabel(find(tasks, id), tasks, blockedBy, now);

  it('an jeder Task, die eine heute fällige aufhält, auch über mehrere Schritte', () => {
    const tasks = workshopWith({ 'Regale aufbauen': { due_date: today } });
    const hint = { kind: 'today', count: 1 };
    expect(label('Boden streichen', tasks)).toEqual(hint);
    expect(label('Regale aussuchen', tasks)).toEqual(hint);
    expect(label('Grundriss ausmessen', tasks)).toEqual(hint);
    // Unbeteiligt, die fällige selbst und was erst danach kommt: kein Hinweis.
    for (const id of ['Inventarliste schreiben', 'Regale aufbauen', 'Werkbank aufstellen']) {
      expect(label(id, tasks)).toBeNull();
    }
  });

  it('ab dem Tag danach „overdue“, nach heute noch nichts', () => {
    const late = workshopWith({ 'Regale aufbauen': { due_date: yesterday } });
    expect(label('Boden streichen', late)).toEqual({ kind: 'overdue', count: 1 });
    const later = workshopWith({ 'Regale aufbauen': { due_date: tomorrow } });
    expect(label('Boden streichen', later)).toBeNull();
  });

  it('gibt es beides, zählt nur „overdue“', () => {
    const tasks = workshopWith({
      'Regale aussuchen': { due_date: today },
      'Regale aufbauen': { due_date: yesterday },
      'Werkbank aufstellen': { due_date: yesterday },
    });
    expect(label('Grundriss ausmessen', tasks)).toEqual({ kind: 'overdue', count: 2 });
  });

  it('zählt jede fällige Task einmal, auch wenn mehrere Wege zu ihr führen', () => {
    const tasks = [
      task('Anfang', 1),
      task('links', 2),
      task('rechts', 3),
      task('Ende', 4, { due_date: today }),
      task('danach', 5, { due_date: today }),
    ];
    const blockedBy = [
      pair('links', 'Anfang'),
      pair('rechts', 'Anfang'),
      pair('Ende', 'Anfang'),
      pair('Ende', 'links'),
      pair('Ende', 'rechts'),
      pair('danach', 'Ende'),
    ];
    expect(label('Anfang', tasks, blockedBy)).toEqual({ kind: 'today', count: 2 });
    expect(label('links', tasks, blockedBy)).toEqual({ kind: 'today', count: 2 });
    expect(label('Ende', tasks, blockedBy)).toEqual({ kind: 'today', count: 1 });
  });

  /** Grundriss ausmessen → Regale aussuchen → Regale aufbauen (heute fällig), eine davon in `state`. */
  const chainWith = (state: Partial<Task>) =>
    ['Grundriss ausmessen', 'Regale aussuchen', 'Regale aufbauen'].map((id) =>
      workshopWith({ [id]: state }).map((t) =>
        t.id === 'Regale aufbauen' ? { ...t, due_date: today } : t,
      ),
    );

  it('wartende und zurückgestellte Tasks sind offen: am Anfang, dazwischen und am Ende', () => {
    for (const tasks of [...chainWith(waiting), ...chainWith(snoozed)]) {
      expect(label('Grundriss ausmessen', tasks)).toEqual({ kind: 'today', count: 1 });
    }
  });

  it('erledigte und gelöschte Tasks halten nicht auf und zählen nicht', () => {
    for (const tasks of [...chainWith(done), ...chainWith(trashed)]) {
      expect(label('Grundriss ausmessen', tasks)).toBeNull();
    }
  });

  it('das eigene Due date zählt nicht, und ohne geladene Verbindungen steht nichts da', () => {
    const tasks = workshopWith({
      'Boden streichen': { due_date: today },
      'Regale aufbauen': { due_date: today },
    });
    expect(label('Boden streichen', tasks)).toEqual({ kind: 'today', count: 1 });
    expect(blocksDueLabel(find(tasks, 'Boden streichen'), tasks, undefined, now)).toBeNull();
  });

  it('rechnet mit dem Berliner Kalendertag um Mitternacht', () => {
    const tasks = workshopWith({ 'Regale aufbauen': { due_date: tomorrow } });
    const at = (time: string) =>
      blocksDueLabel(find(tasks, 'Boden streichen'), tasks, workshopBlockedBy, new Date(time));
    expect(at('2026-12-23T22:59:59Z')).toBeNull();
    expect(at('2026-12-23T23:00:00Z')?.kind).toBe('today');
    expect(at('2026-12-24T23:00:00Z')?.kind).toBe('overdue');
  });

  it('hängt nicht an einem Kreis und zählt die Task nicht als von sich selbst aufgehalten', () => {
    const tasks = [task('a', 1, { due_date: today }), task('b', 2)];
    const blockedBy = [pair('b', 'a'), pair('a', 'b')];
    expect(label('a', tasks, blockedBy)).toBeNull();
    expect(label('b', tasks, blockedBy)).toEqual({ kind: 'today', count: 1 });
  });
});

describe('blockerChoicesOf: Auswahl unter Add', () => {
  const choices = (id: string, tasks = workshop, blockedBy = workshopBlockedBy, search = '') =>
    blockerChoicesOf(find(tasks, id), tasks, blockedBy, search).map(
      (choice) => `${choice.task.id}${choice.loop ? ' (gesperrt)' : ''}`,
    );

  it('offene Tasks des Project ohne sich selbst und schon gewählte, früher angelegt zuerst', () => {
    const expected = [
      'Grundriss ausmessen',
      'Inventarliste schreiben',
      'Zusage vom Elektriker',
      'Steckdosen prüfen',
      'Werkbank aufstellen (gesperrt)',
    ];
    expect(choices('Regale aufbauen')).toEqual(expected);
    expect(choices('Regale aufbauen', workshop.toReversed())).toEqual(expected);
  });

  it('sperrt alle, die diese Task über einen oder mehrere Schritte aufhält', () => {
    expect(choices('Grundriss ausmessen')).toEqual([
      'Boden streichen',
      'Inventarliste schreiben',
      'Zusage vom Elektriker',
      'Regale aussuchen (gesperrt)',
      'Regale aufbauen (gesperrt)',
      'Steckdosen prüfen',
      'Werkbank aufstellen (gesperrt)',
    ]);
  });

  it('ein Kreis zählt auch über erledigte, gelöschte und nicht geladene Tasks', () => {
    const blockedBy = [pair('ende', 'mitte'), pair('mitte', 'anfang')];
    for (const middle of [[task('mitte', 2, done)], [task('mitte', 2, trashed)], []]) {
      const tasks = [task('anfang', 1), ...middle, task('ende', 3)];
      expect(choices('anfang', tasks, blockedBy)).toEqual(['ende (gesperrt)']);
    }
  });

  it('zeigt keine erledigten, gelöschten und keine aus anderen Projects', () => {
    const tasks = [
      task('task', 1),
      task('offen', 2),
      task('wartet', 3, waiting),
      task('zurückgestellt', 4, snoozed),
      task('erledigt', 5, done),
      task('gelöscht', 6, trashed),
      task('anderes Project', 7, { project: 'p2' }),
      task('ohne Project', 8, { project: '' }),
    ];
    expect(choices('task', tasks, [])).toEqual(['offen', 'wartet', 'zurückgestellt']);
  });

  it('nichts an einer Task ohne Project', () => {
    const tasks = [task('a', 1, { project: '' }), task('b', 2, { project: '' })];
    expect(choices('a', tasks, [])).toEqual([]);
  });

  it('das Suchfeld engt auf den Titel ein, ohne Groß- und Kleinschreibung, auch gesperrte', () => {
    expect(choices('Grundriss ausmessen', workshop, workshopBlockedBy, ' REGALE ')).toEqual([
      'Regale aussuchen (gesperrt)',
      'Regale aufbauen (gesperrt)',
    ]);
    expect(choices('Boden streichen', workshop, workshopBlockedBy, 'PRÜF')).toEqual([
      'Steckdosen prüfen',
    ]);
    expect(choices('Boden streichen', workshop, workshopBlockedBy, 'nichts davon')).toEqual([]);
  });

  it('hängt nicht an einem Kreis', () => {
    const tasks = [task('a', 1), task('b', 2), task('c', 3)];
    expect(choices('c', tasks, [pair('a', 'b'), pair('b', 'a')])).toEqual(['a', 'b']);
  });
});

describe('removedByMove: „Removes 2 “Blocked by” links“', () => {
  const count = (id: string, projectId: string) =>
    removedByMove(find(workshop, id), workshopBlockedBy, projectId);

  it('zählt beide Richtungen, in ein anderes Project oder in keines', () => {
    expect(count('Regale aufbauen', 'p2')).toBe(3);
    expect(count('Regale aufbauen', '')).toBe(3);
    expect(count('Grundriss ausmessen', 'p2')).toBe(1);
  });

  it('0 ohne Verbindungen und wenn das Project gleich bleibt', () => {
    expect(count('Inventarliste schreiben', 'p2')).toBe(0);
    expect(count('Regale aufbauen', 'p1')).toBe(0);
  });
});

describe('Today mark an einer blockierten Task (Story 10)', () => {
  const marked = { 'Regale aussuchen': { today_mark: today } };
  const state = (tasks: Task[]) => {
    const own = find(tasks, 'Regale aussuchen');
    const blocked = isBlocked(own, tasks, workshopBlockedBy);
    return { shown: showsTodayMark(own, blocked), possible: canMarkToday(own, blocked) };
  };

  it('ausgeblendet und nicht setzbar, solange sie blockiert ist; danach am selben Tag wieder da', () => {
    expect(state(workshopWith(marked))).toEqual({ shown: false, possible: false });
    expect(state(workshopWith({ ...marked, 'Grundriss ausmessen': done }))).toEqual({
      shown: true,
      possible: true,
    });
  });

  it('ohne Stern erscheint nach dem Freiwerden keiner', () => {
    expect(state(workshopWith({ 'Grundriss ausmessen': done }))).toEqual({
      shown: false,
      possible: true,
    });
  });
});
