import { describe, expect, it } from 'vitest';

import { openGroupsOf, projectStepsOf, type BlockedBy } from './blockers';
import {
  addTaskChoicesOf,
  boardColumnsOf,
  boardPlacesOf,
  boardsLeftByMove,
  boardsOf,
  columnAfterDelete,
  pillStateOf,
  type Board,
  type BoardData,
  type Card,
  type Column,
  type ColumnSets,
} from './boards';
import type { ChecklistItem } from './checklist';
import type { Task } from './tasks';

// Vorgabe M6 (Issue #75): Boards in der App ableiten (Spec M6, Stories 4, 8, 12 bis 18 und 20; ADR 0004).

const waiting: Partial<Task> = { availability: 'waiting' };
const snoozed: Partial<Task> = { availability: 'snoozed', snooze_date: '2027-01-04' };
const done: Partial<Task> = { status: 'done', completed_at: '2026-12-22 08:00:00.000Z' };
const trashed: Partial<Task> = { deleted_at: '2026-12-22 08:00:00.000Z' };

const at = (day: number) => `2026-12-${String(day).padStart(2, '0')} 10:00:00.000Z`;

/** Eine Task im Project p1. `day` ist der Tag im Dezember, an dem sie angelegt wurde. */
function task(id: string, day = 1, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    area: 'side_projects',
    project: 'p1',
    inbox_at: at(day),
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
    created: at(day),
    updated: at(day),
    ...fields,
  };
}

function board(id: string, day = 1, project = 'p1'): Board {
  return { id, owner: 'u1', project, name: id, created: at(day), updated: at(day) };
}

function column(boardId: string, name: string, sets: ColumnSets, position: number): Column {
  return {
    id: `${boardId}/${name}`,
    owner: 'u1',
    board: boardId,
    name,
    sets,
    position,
    created: at(1),
    updated: at(1),
  };
}

/** `column` ist der Name der gemerkten Column. */
function card(boardId: string, taskId: string, name: string, position: number): Card {
  return {
    id: `${boardId}:${taskId}`,
    owner: 'u1',
    board: boardId,
    task: taskId,
    column: `${boardId}/${name}`,
    position,
    created: at(1),
    updated: at(1),
  };
}

/** Das Board „Umbau“ der Spec. Die Columns kommen absichtlich nicht in ihrer Reihenfolge an. */
const umbauColumns = [
  column('Umbau', 'Done', 'done', 9),
  column('Umbau', 'Review', '', 2.5),
  column('Umbau', 'To do', '', 1),
  column('Umbau', 'Waiting', 'waiting', 3),
  column('Umbau', 'Doing', 'in_progress', 2),
];
/** Ein Board ohne Waiting-Column. */
const einkaufColumns = [
  column('Einkauf', 'To do', '', 1),
  column('Einkauf', 'Doing', 'in_progress', 2),
  column('Einkauf', 'Done', 'done', 3),
];

/** Beide Boards mit diesen Cards. */
function boardsWith(...cards: Card[]): BoardData {
  return {
    boards: [board('Einkauf', 5), board('Umbau', 2)],
    columns: [...einkaufColumns, ...umbauColumns],
    cards,
  };
}

/** Die Titel je Column, so wie das Board zu sehen ist. Leere Columns fehlen. */
function shown(data: BoardData | undefined, tasks: readonly Task[], boardId = 'Umbau') {
  return Object.fromEntries(
    boardColumnsOf(data, tasks, boardId)
      .filter(({ cards }) => cards.length > 0)
      .map(({ column, cards }) => [column.name, cards.map(({ task }) => task.title)]),
  );
}

const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);

describe('boardsOf: Reiter eines Project', () => {
  it('nur die Boards dieses Project, früher angelegt zuerst', () => {
    const data = boardsWith();
    const boards = [...data.boards, board('Netzplan', 1, 'p2')];
    expect(ids(boardsOf({ ...data, boards }, 'p1'))).toEqual(['Umbau', 'Einkauf']);
    expect(ids(boardsOf({ ...data, boards }, 'p2'))).toEqual(['Netzplan']);
    expect(boardsOf({ ...data, boards }, 'p3')).toEqual([]);
  });
});

describe('boardColumnsOf: wo eine Card steht', () => {
  const names = (data: BoardData, boardId: string) =>
    boardColumnsOf(data, [], boardId).map(({ column }) => column.name);

  it('alle Columns des Board in ihrer Reihenfolge, auch die leeren', () => {
    expect(names(boardsWith(), 'Umbau')).toEqual(['To do', 'Doing', 'Review', 'Waiting', 'Done']);
    expect(names(boardsWith(), 'Einkauf')).toEqual(['To do', 'Doing', 'Done']);
    expect(names(boardsWith(), 'gelöscht')).toEqual([]);
  });

  it('der Zustand der Task entscheidet, sonst die gemerkte Column', () => {
    const data = boardsWith(card('Umbau', 'Regale', 'Review', 1));
    const where = (fields: Partial<Task>) => shown(data, [task('Regale', 1, fields)]);
    expect(where({})).toEqual({ Review: ['Regale'] });
    expect(where(done)).toEqual({ Done: ['Regale'] });
    expect(where(waiting)).toEqual({ Waiting: ['Regale'] });
    expect(where({ ...waiting, ...done })).toEqual({ Done: ['Regale'] });
    // Snoozed bleibt liegen und zeigt nur die Pille (Story 17).
    expect(where(snoozed)).toEqual({ Review: ['Regale'] });
    expect(where({ ...snoozed, ...done })).toEqual({ Done: ['Regale'] });
    expect(where(trashed)).toEqual({});
    expect(where({ ...done, ...trashed })).toEqual({});
  });

  it('ohne Waiting-Column bleibt eine wartende Card liegen (Story 14)', () => {
    const data = boardsWith(card('Einkauf', 'Regale', 'Doing', 1));
    expect(shown(data, [task('Regale', 1, waiting)], 'Einkauf')).toEqual({ Doing: ['Regale'] });
  });

  it('dieselbe Task auf zwei Boards: je Board in ihrer eigenen Column', () => {
    const data = boardsWith(
      card('Umbau', 'Regale', 'Review', 1),
      card('Einkauf', 'Regale', 'To do', 1),
    );
    const open = [task('Regale')];
    expect(shown(data, open)).toEqual({ Review: ['Regale'] });
    expect(shown(data, open, 'Einkauf')).toEqual({ 'To do': ['Regale'] });
    const waits = [task('Regale', 1, waiting)];
    expect(shown(data, waits)).toEqual({ Waiting: ['Regale'] });
    expect(shown(data, waits, 'Einkauf')).toEqual({ 'To do': ['Regale'] });
  });

  it('nach position, auch zwischen Cards aus verschiedenen gemerkten Columns in Waiting', () => {
    const data = boardsWith(
      card('Umbau', 'd', 'To do', 4),
      card('Umbau', 'a', 'Review', 1),
      card('Umbau', 'c', 'To do', 2.5),
      card('Umbau', 'b', 'Review', 2),
      card('Umbau', 'e', 'To do', 0.5),
    );
    const tasks = ['a', 'b', 'c', 'd', 'e'].map((id, i) => task(id, 9 - i));
    expect(shown(data, tasks)).toEqual({ Review: ['a', 'b'], 'To do': ['e', 'c', 'd'] });
    const waits = tasks.map((t) => ({ ...t, ...waiting }));
    expect(shown(data, waits)).toEqual({ Waiting: ['e', 'a', 'b', 'c', 'd'] });
  });

  it('in Done stehen die zuletzt erledigten oben, egal an welchem Platz (Story 18)', () => {
    const data = boardsWith(
      card('Umbau', 'alt', 'To do', 1),
      card('Umbau', 'neu', 'Review', 2),
      card('Umbau', 'mittel', 'To do', 3),
    );
    const finished = (id: string, day: number) =>
      task(id, 1, { status: 'done', completed_at: at(day) });
    const tasks = [finished('alt', 3), finished('mittel', 10), finished('neu', 20)];
    expect(shown(data, tasks)).toEqual({ Done: ['neu', 'mittel', 'alt'] });
  });

  it('länger erledigte Tasks laden nach: Bis dahin fehlen nur ihre Cards', () => {
    const data = boardsWith(
      card('Umbau', 'lange erledigt', 'To do', 1),
      card('Umbau', 'offen', 'To do', 2),
    );
    expect(shown(data, [task('offen')])).toEqual({ 'To do': ['offen'] });
  });

  it('fehlt die gemerkte Column noch in den Daten, steht die Card in der ersten, die Cards nimmt', () => {
    // Ein anderes Gerät hat sie gelöscht, und die Cards sind noch von vorher geladen.
    const data = boardsWith(
      card('Umbau', 'offen', 'gelöscht', 1),
      card('Umbau', 'wartet', 'gelöscht', 2),
    );
    const tasks = [task('offen'), task('wartet', 1, waiting)];
    expect(shown(data, tasks)).toEqual({ 'To do': ['offen'], Waiting: ['wartet'] });
    expect(boardPlacesOf(data, task('offen')).map(({ column }) => column.name)).toEqual(['To do']);
  });

  it('veraltete Cards zeigen nach einem Projektwechsel keine fremde Task mehr', () => {
    const data = boardsWith(card('Umbau', 'Regale', 'Review', 1));
    expect(shown(data, [task('Regale', 1, { project: 'p2' })])).toEqual({});
    expect(boardColumnsOf({ ...data, boards: [] }, [task('Regale')], 'Umbau')).toEqual([]);
  });

  it('eine inzwischen zu Waiting gewordene Column ist kein gemerkter Platz mehr', () => {
    const data = boardsWith(card('Umbau', 'Regale', 'Waiting', 1));
    const regale = task('Regale');
    expect(shown(data, [regale])).toEqual({ 'To do': ['Regale'] });
    expect(boardPlacesOf(data, regale).map(({ column }) => column.name)).toEqual(['To do']);
  });

  it('nennt zu jeder Card die Card selbst und ihre Task', () => {
    const data = boardsWith(card('Umbau', 'Regale', 'Review', 1));
    const regale = task('Regale', 1, waiting);
    const cards = boardColumnsOf(data, [regale], 'Umbau').flatMap((entry) => entry.cards);
    expect(cards).toEqual([{ card: data.cards[0], task: regale }]);
  });

  it('ändert weder die geladenen Daten noch ihre Reihenfolge', () => {
    const data = boardsWith(card('Umbau', 'b', 'To do', 2), card('Umbau', 'a', 'To do', 1));
    const before = structuredClone(data);
    boardColumnsOf(data, [task('a'), task('b')], 'Umbau');
    boardsOf(data, 'p1');
    expect(data).toEqual(before);
  });
});

describe('boardPlacesOf: „Umbau · Review“ in den Details (Story 12)', () => {
  const data = boardsWith(
    card('Einkauf', 'Regale', 'Doing', 1),
    card('Umbau', 'Regale', 'Review', 1),
    card('Umbau', 'Boden', 'To do', 2),
  );
  const places = (t: Task) =>
    boardPlacesOf(data, t).map(({ board, column }) => `${board.name} · ${column.name}`);

  it('eine Zeile je Board, früher angelegte Boards zuerst', () => {
    expect(places(task('Regale'))).toEqual(['Umbau · Review', 'Einkauf · Doing']);
    expect(places(task('Boden'))).toEqual(['Umbau · To do']);
    expect(places(task('ohne Card'))).toEqual([]);
  });

  it('nennt die Column, in der die Card zu sehen ist', () => {
    expect(places(task('Regale', 1, waiting))).toEqual(['Umbau · Waiting', 'Einkauf · Doing']);
    expect(places(task('Regale', 1, done))).toEqual(['Umbau · Done', 'Einkauf · Done']);
  });
});

describe('pillStateOf: Statuspille', () => {
  const item = (taskId: string, ticked: boolean): ChecklistItem => ({
    id: `${taskId}-${ticked ? 'an' : 'aus'}`,
    owner: 'u1',
    task: taskId,
    title: 'Punkt',
    done: ticked,
    position: 1,
    created: at(1),
    updated: at(1),
  });
  const doing = boardsWith(card('Umbau', 'Regale', 'Doing', 1));
  const review = boardsWith(card('Umbau', 'Regale', 'Review', 1));
  const ticked = [item('Regale', true)];
  const state = (
    fields: Partial<Task>,
    items: ChecklistItem[],
    boards: BoardData | undefined,
    blockedBy: BlockedBy[] = [],
  ) => {
    const regale = task('Regale', 2, fields);
    return pillStateOf(regale, [task('Blocker'), regale], blockedBy, items, boards);
  };

  it('In progress durch die Checklist oder durch die Column (Story 16)', () => {
    expect(state({}, [], boardsWith())).toBe('open');
    expect(state({}, ticked, boardsWith())).toBe('inProgress');
    expect(state({}, [], doing)).toBe('inProgress');
    expect(state({}, ticked, doing)).toBe('inProgress');
    expect(state({}, ticked, review)).toBe('inProgress');
    expect(state({}, [], review)).toBe('open');
    expect(state({}, [item('Regale', false)], review)).toBe('open');
  });

  it('eine Column auf einem von mehreren Boards genügt', () => {
    const both = boardsWith(
      card('Umbau', 'Regale', 'Review', 1),
      card('Einkauf', 'Regale', 'Doing', 1),
    );
    expect(state({}, [], both)).toBe('inProgress');
  });

  it('Checklist und Cards anderer Tasks zählen nicht', () => {
    const other = boardsWith(card('Umbau', 'Boden', 'Doing', 1));
    expect(state({}, [item('Boden', true)], other)).toBe('open');
  });

  it('Done, Waiting, Snoozed und Blocked gehen vor', () => {
    const blockedBy = [
      { id: 'b', owner: 'u1', task: 'Regale', blocker: 'Blocker', created: at(3) },
    ];
    for (const [items, boards] of [
      [ticked, boardsWith()],
      [[], doing],
      [ticked, doing],
    ] as const) {
      expect(state(done, [...items], boards, blockedBy)).toBe('done');
      expect(state(waiting, [...items], boards, blockedBy)).toBe('waiting');
      expect(state(snoozed, [...items], boards, blockedBy)).toBe('snoozed');
      expect(state({}, [...items], boards, blockedBy)).toBe('blocked');
    }
  });

  it('ohne geladene Boards oder Verbindungen zählt, was geladen ist', () => {
    const regale = task('Regale');
    expect(pillStateOf(regale, [regale], undefined, [], undefined)).toBe('open');
    expect(pillStateOf(regale, [regale], undefined, ticked, undefined)).toBe('inProgress');
    expect(pillStateOf(regale, [regale], undefined, [], doing)).toBe('inProgress');
  });
});

describe('addTaskChoicesOf: Auswahl unter Add task (Story 4)', () => {
  const tasks = [
    task('Regale aussuchen', 7),
    task('Farbreste wegbringen', 1, { project: '', area: '' }),
    task('Boden streichen', 3),
    task('liegt schon hier', 4),
    task('wartet', 5, waiting),
    task('zurückgestellt', 6, snoozed),
    task('Altglas wegbringen', 2, { project: '', area: 'personal' }),
    task('anderes Project', 1, { project: 'p2' }),
    task('erledigt', 1, done),
    task('im Trash', 1, trashed),
  ];
  const data = boardsWith(
    card('Umbau', 'liegt schon hier', 'Review', 1),
    card('Einkauf', 'Boden streichen', 'To do', 1),
  );
  const choices = (search: string) => ids(addTaskChoicesOf(data, tasks, 'Umbau', search));

  it('erst die offenen Tasks des Project, dann die ohne Project, je früher angelegt zuerst', () => {
    expect(choices('')).toEqual([
      'Boden streichen',
      'wartet',
      'zurückgestellt',
      'Regale aussuchen',
      'Farbreste wegbringen',
      'Altglas wegbringen',
    ]);
  });

  it('sucht im Titel ohne Groß- und Kleinschreibung und Leerzeichen am Rand', () => {
    expect(choices('  WEG ')).toEqual(['Farbreste wegbringen', 'Altglas wegbringen']);
    expect(choices('ZURÜCK')).toEqual(['zurückgestellt']);
    expect(choices('liegt schon')).toEqual([]);
    expect(choices('anderes')).toEqual([]);
  });

  it('auf einem anderen Board zählt dessen eigene Belegung', () => {
    const einkauf = ids(addTaskChoicesOf(data, tasks, 'Einkauf', ''));
    expect(einkauf).toContain('liegt schon hier');
    expect(einkauf).not.toContain('Boden streichen');
  });

  it('ein inzwischen gelöschtes Board bietet nichts an', () => {
    expect(addTaskChoicesOf(data, tasks, 'gelöscht', '')).toEqual([]);
  });
});

describe('boardsLeftByMove: Hinweis vor dem Umzug (Story 20)', () => {
  const data = boardsWith(
    card('Einkauf', 'Regale', 'Doing', 1),
    card('Umbau', 'Regale', 'Review', 1),
    card('Umbau', 'Boden', 'To do', 2),
  );

  it('alle Boards mit einer Card der Task, auch beim Umzug in kein Project', () => {
    expect(ids(boardsLeftByMove(data, task('Regale'), 'p2'))).toEqual(['Umbau', 'Einkauf']);
    expect(ids(boardsLeftByMove(data, task('Regale'), ''))).toEqual(['Umbau', 'Einkauf']);
    expect(ids(boardsLeftByMove(data, task('Boden'), 'p2'))).toEqual(['Umbau']);
  });

  it('keine, wenn das Project bleibt oder die Task auf keinem Board liegt', () => {
    expect(boardsLeftByMove(data, task('Regale'), 'p1')).toEqual([]);
    expect(boardsLeftByMove(data, task('ohne Card'), 'p2')).toEqual([]);
  });
});

describe('Boards noch nicht geladen oder Ladefehler', () => {
  it('es gibt keine Boards und keinen Fehler', () => {
    const tasks = [task('Regale')];
    expect(boardsOf(undefined, 'p1')).toEqual([]);
    expect(boardColumnsOf(undefined, tasks, 'Umbau')).toEqual([]);
    expect(boardPlacesOf(undefined, task('Regale'))).toEqual([]);
    expect(addTaskChoicesOf(undefined, tasks, 'Umbau', '')).toEqual([]);
    expect(boardsLeftByMove(undefined, task('Regale'), 'p2')).toEqual([]);
  });

  // Inbox und List fragen die Boards gar nicht erst. Dieser Test ist deshalb schon grün und soll es bleiben:
  // Board-Tasks stehen weiter in der Inbox (Story 8), und fehlende Boards verstecken keine Task.
  it('Inbox und List kommen ohne Boards aus und zeigen jede Task', () => {
    const tasks = [task('Boden', 1), task('Regale', 2), task('Elektriker', 3, waiting)];
    const groups = openGroupsOf(tasks, [], 'all');
    expect(ids(groups.inbox)).toEqual(['Regale', 'Boden']);
    expect(ids(groups.waiting)).toEqual(['Elektriker']);
    expect(ids(projectStepsOf(tasks, [], 'p1'))).toEqual(['Boden', 'Regale', 'Elektriker']);
  });
});

describe('columnAfterDelete (Story 11)', () => {
  const after = (columns: Column[], name: string) => {
    const ordered = [...columns].sort((a, b) => a.position - b.position);
    return columnAfterDelete(ordered, `Umbau/${name}`)?.name;
  };

  it('nimmt die nächste Column daneben, bei gleichem Abstand die linke, nie Waiting oder Done', () => {
    expect(after(umbauColumns, 'Doing')).toBe('To do');
    expect(after(umbauColumns, 'Review')).toBe('Doing');
    expect(after(umbauColumns, 'To do')).toBe('Doing');
  });

  it('findet keine, wenn es die letzte ist', () => {
    const last = umbauColumns.filter(
      ({ sets, name }) => sets !== 'in_progress' && name !== 'Review',
    );
    expect(after(last, 'To do')).toBeUndefined();
  });
});
