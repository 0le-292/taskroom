import { isBlocked, type BlockedBy } from './blockers';
import { isInProgress, type ChecklistItem } from './checklist';
import type { Task } from './tasks';

/**
 * Boards (Spec M6; GLOSSARY.md, Board, Column und Card). Die Regeln des Servers legen server/m6_*_test.go
 * fest. Eine Card merkt sich nur ihre Column; wo sie erscheint, wird hier abgeleitet (ADR 0004).
 *
 * `data` sind alle Boards des Nutzers mit Columns und Cards. `undefined` heißt: noch nicht vollständig
 * geladen oder Ladefehler. Dann gibt es keine Boards, und alles andere sieht aus wie ohne.
 */

/** Namen der Collections, wie in `server/migrations`. */
export const boardsCollection = 'boards';
export const columnsCollection = 'columns';
export const cardsCollection = 'cards';

/** Höchstlänge der Namen von Boards und Columns. */
export const BOARD_NAME_MAX_LENGTH = 60;

/** Ein Board, wie der Server es liefert. */
export interface Board {
  /** Vergibt die App (ADR 0002). */
  id: string;
  owner: string;
  /** Steht nach dem Anlegen fest. */
  project: string;
  /** 1 bis 60 Zeichen, getrimmt. */
  name: string;
  created: string;
  updated: string;
}

/** Was eine Column an ihren Tasks setzt; `''`: nichts, sie ist nur ein Platz. */
export type ColumnSets = '' | 'in_progress' | 'waiting' | 'done';

/** Eine Column, wie der Server sie liefert. */
export interface Column {
  id: string;
  owner: string;
  board: string;
  /** 1 bis 60 Zeichen, getrimmt. */
  name: string;
  sets: ColumnSets;
  /** Reihenfolge auf dem Board, aufsteigend, Done zuletzt. Setzt nur der Server. */
  position: number;
  created: string;
  updated: string;
}

/** Eine Card, wie der Server sie liefert. */
export interface Card {
  id: string;
  owner: string;
  board: string;
  task: string;
  /** Die gemerkte Column, nie eine mit Waiting oder Done. */
  column: string;
  /** Reihenfolge aller Cards des Board, über die Columns hinweg. Setzt nur der Server. */
  position: number;
  created: string;
  updated: string;
}

export interface BoardData {
  boards: readonly Board[];
  columns: readonly Column[];
  cards: readonly Card[];
}

function columnsOf(data: BoardData, boardId: string) {
  return data.columns.filter((c) => c.board === boardId).sort((a, b) => a.position - b.position);
}

export function takesCards(column: Column) {
  return column.sets === '' || column.sets === 'in_progress';
}

/** Wohin die Cards beim Löschen einer Column rücken: die nächste daneben, bei gleichem Abstand links. */
export function columnAfterDelete(columns: readonly Column[], id: string): Column | undefined {
  const at = columns.findIndex((column) => column.id === id);
  for (let distance = 1; distance < columns.length; distance++) {
    for (const column of [columns[at - distance], columns[at + distance]]) {
      if (column && takesCards(column)) return column;
    }
  }
  return undefined;
}

function visibleColumn(columns: Column[], card: Card, task: Task) {
  if (task.status === 'done') return columns.find((c) => c.sets === 'done');
  if (task.availability === 'waiting') {
    const waiting = columns.find((c) => c.sets === 'waiting');
    if (waiting) return waiting;
  }
  return columns.find((c) => c.id === card.column && takesCards(c)) ?? columns.find(takesCards);
}

/** Die Boards eines Project für die Reiter, früher angelegt zuerst. */
export function boardsOf(data: BoardData | undefined, projectId: string): Board[] {
  return (
    data?.boards
      .filter((b) => b.project === projectId)
      .sort((a, b) => a.created.localeCompare(b.created)) ?? []
  );
}

/** Eine Card mit ihrer Task. */
export interface BoardCard {
  card: Card;
  task: Task;
}

/** Eine Column mit den Cards, die gerade in ihr stehen. */
export interface BoardColumn {
  column: Column;
  cards: BoardCard[];
}

/**
 * Das Board, wie es zu sehen ist: alle Columns in ihrer Reihenfolge, darin die Cards.
 *
 * Eine Card steht unter Done, wenn ihre Task erledigt ist, in der Waiting-Column, wenn sie wartet und das
 * Board eine hat, sonst in der gemerkten Column (ADR 0004). Tasks im Trash fehlen. In Done stehen die
 * zuletzt erledigten oben, sonst gilt `position`. Fehlt die gemerkte Column in den Daten, steht die Card in
 * der ersten Column ohne Waiting und Done, damit keine verschwindet.
 *
 * `tasks` ist der Workset und dazu die länger erledigten Tasks, jede einmal. Solange diese noch laden,
 * fehlen nur ihre Cards.
 */
export function boardColumnsOf(
  data: BoardData | undefined,
  tasks: readonly Task[],
  boardId: string,
): BoardColumn[] {
  if (!data) return [];
  const board = data.boards.find((b) => b.id === boardId);
  if (!board) return [];
  const columns = columnsOf(data, boardId);
  const byTask = new Map(tasks.map((t) => [t.id, t]));
  const groups = new Map(columns.map((column) => [column, [] as BoardCard[]]));
  for (const card of data.cards) {
    if (card.board !== boardId) continue;
    const task = byTask.get(card.task);
    if (!task || task.deleted_at || task.project !== board.project) continue;
    const column = visibleColumn(columns, card, task);
    if (column) groups.get(column)?.push({ card, task });
  }
  return Array.from(groups, ([column, cards]) => {
    cards.sort((a, b) =>
      column.sets === 'done'
        ? b.task.completed_at.localeCompare(a.task.completed_at)
        : a.card.position - b.card.position,
    );
    return { column, cards };
  });
}

/** Wo eine Task auf einem Board steht, für „Umbau · Review“ in den Details. */
export interface BoardPlace {
  board: Board;
  column: Column;
}

/**
 * Alle Plätze einer Task, früher angelegte Boards zuerst: dieselbe Column, in der die Card auf dem Board
 * zu sehen ist (Spec M6, Story 12).
 */
export function boardPlacesOf(data: BoardData | undefined, task: Task): BoardPlace[] {
  if (!data) return [];
  const cards = new Map(data.cards.filter((c) => c.task === task.id).map((c) => [c.board, c]));
  return boardsOf(data, task.project).flatMap((board) => {
    const card = cards.get(board.id);
    const column = card && visibleColumn(columnsOf(data, board.id), card, task);
    return column ? [{ board, column }] : [];
  });
}

/** Was die Statuspille zeigt. */
export type PillState = 'done' | 'waiting' | 'snoozed' | 'blocked' | 'inProgress' | 'open';

/**
 * Der Zustand einer Task für die Statuspille. In progress gilt, wenn ein Checklist item abgehakt ist oder
 * eine Card in einer Column liegt, die es setzt (Spec M6, Story 16); Done, Waiting, Snoozed und Blocked
 * gehen vor. `tasks` ist der Workset, `items` sind mindestens die Checklist items dieser Task.
 */
export function pillStateOf(
  task: Task,
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[] | undefined,
  items: readonly ChecklistItem[],
  data: BoardData | undefined,
): PillState {
  if (task.status === 'done') return 'done';
  if (task.availability !== 'available') return task.availability;
  if (isBlocked(task, tasks, blockedBy)) return 'blocked';
  return isInProgress(task, items) ||
    boardPlacesOf(data, task).some((p) => p.column.sets === 'in_progress')
    ? 'inProgress'
    : 'open';
}

/**
 * Die Auswahl unter `Add task` (Spec M6, Story 4): offene Tasks, die noch nicht auf dem Board liegen, aus
 * seinem Project und danach die ohne Project; in beiden Teilen früher angelegt zuerst. `search` engt ein
 * wie die Search: Titel, die den Text enthalten, ohne Groß- und Kleinschreibung und Leerzeichen am Rand;
 * leer zeigt alles.
 */
export function addTaskChoicesOf(
  data: BoardData | undefined,
  tasks: readonly Task[],
  boardId: string,
  search: string,
): Task[] {
  const board = data?.boards.find((b) => b.id === boardId);
  if (!board || !data) return [];
  const present = new Set(data.cards.filter((c) => c.board === boardId).map((c) => c.task));
  return cardChoices(tasks, board.project, present, search);
}

export function cardChoices(
  tasks: readonly Task[],
  project: string,
  present: Set<string>,
  search: string,
) {
  const term = search.trim().toLowerCase();
  return tasks
    .filter(
      (t) =>
        t.status === 'open' &&
        !t.deleted_at &&
        (!t.project || t.project === project) &&
        !present.has(t.id) &&
        t.title.toLowerCase().includes(term),
    )
    .sort((a, b) => Number(!a.project) - Number(!b.project) || a.created.localeCompare(b.created));
}

/**
 * Die Boards, die eine Task bei einem Move in dieses Project (`''`: in keines) verlässt, für den Hinweis
 * davor (Spec M6, Story 20), früher angelegt zuerst. Keine, wenn das Project gleich bleibt.
 */
export function boardsLeftByMove(
  data: BoardData | undefined,
  task: Task,
  projectId: string,
): Board[] {
  if (task.project === projectId) return [];
  return boardsOf(data, task.project).filter((board) =>
    data?.cards.some((c) => c.board === board.id && c.task === task.id),
  );
}
