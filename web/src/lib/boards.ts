import { isBlocked, type BlockedBy } from './blockers';
import { isInProgress, type ChecklistItem } from './checklist';
import { compare, oldestFirst } from './order';
import type { Task } from './tasks';
import { isOpen } from './workset';

/**
 * Boards (Spec M6; GLOSSARY.md, Board, Column und Card). Die Regeln des Servers legen server/m6_*_test.go
 * fest. Eine Card merkt sich nur ihre Column; wo sie erscheint, wird hier abgeleitet (ADR 0004).
 *
 * `boards` sind alle Boards des Nutzers mit Columns und Cards. `undefined` heißt: noch nicht vollständig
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

// WEGWERF-CODE (Probe zu #75)
export interface BoardCard {
  card: Card;
  task: Task;
}
export interface BoardColumn {
  column: Column;
  cards: BoardCard[];
}
export interface BoardPlace {
  board: Board;
  column: Column;
}
export type PillState = 'done' | 'waiting' | 'snoozed' | 'blocked' | 'inProgress' | 'open';
const none: BoardData = { boards: [], columns: [], cards: [] };
export function boardsOf(boards: BoardData | undefined, projectId: string): Board[] {
  return (boards ?? none).boards.filter((b) => b.project === projectId).sort(oldestFirst);
}
function columnsOf(boards: BoardData, boardId: string): Column[] {
  return boards.columns.filter((c) => c.board === boardId).sort((a, b) => a.position - b.position);
}
function columnOf(columns: readonly Column[], card: Card, task: Task): Column | undefined {
  const by = (sets: string) => columns.find((c) => c.sets === sets);
  if (task.status === 'done') return by('done');
  return (
    (task.availability === 'waiting' ? by('waiting') : undefined) ??
    columns.find((c) => c.id === card.column) ??
    columns.find((c) => c.sets === '' || c.sets === 'in_progress')
  );
}
export function boardColumnsOf(
  boards: BoardData | undefined,
  tasks: readonly Task[],
  boardId: string,
): BoardColumn[] {
  const data = boards ?? none;
  const columns = columnsOf(data, boardId);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const cards = data.cards
    .filter((c) => c.board === boardId)
    .sort((a, b) => a.position - b.position)
    .flatMap((card) => {
      const task = byId.get(card.task);
      return task && task.deleted_at === '' ? [{ card, task }] : [];
    });
  return columns.map((column) => {
    const here = cards.filter(({ card, task }) => columnOf(columns, card, task) === column);
    if (column.sets === 'done')
      here.sort((a, b) => compare(b.task.completed_at, a.task.completed_at));
    return { column, cards: here };
  });
}
export function boardPlacesOf(boards: BoardData | undefined, task: Task): BoardPlace[] {
  const data = boards ?? none;
  return [...data.boards].sort(oldestFirst).flatMap((board) => {
    const card = data.cards.find((c) => c.board === board.id && c.task === task.id);
    const column = card && columnOf(columnsOf(data, board.id), card, task);
    return column ? [{ board, column }] : [];
  });
}
export function pillStateOf(
  task: Task,
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[] | undefined,
  items: readonly ChecklistItem[],
  boards: BoardData | undefined,
): PillState {
  if (task.status === 'done') return 'done';
  if (task.availability !== 'available') return task.availability;
  if (isBlocked(task, tasks, blockedBy)) return 'blocked';
  return isInProgress(task, items) ||
    boardPlacesOf(boards, task).some(({ column }) => column.sets === 'in_progress')
    ? 'inProgress'
    : 'open';
}
export function addTaskChoicesOf(
  boards: BoardData | undefined,
  tasks: readonly Task[],
  boardId: string,
  search: string,
): Task[] {
  const data = boards ?? none;
  const board = data.boards.find((b) => b.id === boardId);
  if (!board) return [];
  const on = new Set(data.cards.filter((c) => c.board === boardId).map((c) => c.task));
  const query = search.trim().toLowerCase();
  return tasks
    .filter(
      (t) =>
        isOpen(t) &&
        !on.has(t.id) &&
        (t.project === '' || t.project === board.project) &&
        t.title.toLowerCase().includes(query),
    )
    .sort((a, b) => Number(a.project === '') - Number(b.project === '') || oldestFirst(a, b));
}
export function boardsLeftByMove(
  boards: BoardData | undefined,
  task: Task,
  projectId: string,
): Board[] {
  return task.project === projectId ? [] : boardPlacesOf(boards, task).map(({ board }) => board);
}
