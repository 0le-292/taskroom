import type { Task } from './tasks';

/**
 * Inhalt größerer Tasks (Spec M3): Note, Checklist und Progress updates. Datenmodell und Regeln des
 * Servers legt server/m3_content_test.go fest (Vorgabe M3.1, Issue #27).
 */

/** Name der Collection der Checklist items, wie in `server/migrations`. */
export const checklistCollection = 'checklist_items';
/** Name der Collection der Progress updates, wie in `server/migrations`. */
export const progressCollection = 'progress_updates';

/** Höchstlängen (Spec M3, Datenmodell). */
export const NOTE_MAX_LENGTH = 20_000;
export const CHECKLIST_TITLE_MAX_LENGTH = 500;
export const PROGRESS_TEXT_MAX_LENGTH = 2_000;

/** Ein Checklist item, wie der Server es liefert. Kein Task (GLOSSARY.md, Checklist item). */
export interface ChecklistItem {
  id: string;
  /** Owner der Task; unveränderlich. */
  owner: string;
  /** Die Task; unveränderlich. */
  task: string;
  /** 1 bis 500 Zeichen, getrimmt. */
  title: string;
  done: boolean;
  /**
   * Reihenfolge innerhalb der Task, aufsteigend. Ohne Angabe beim Anlegen setzt der Server den
   * Punkt ans Ende; beim Umsortieren setzt die App einen Wert zwischen den neuen Nachbarn
   * (`positionForReorder`), beim Undo nach Löschen den alten Wert.
   */
  position: number;
  created: string;
  updated: string;
}

/** Ein Progress update, wie der Server es liefert (GLOSSARY.md, Progress update). */
export interface ProgressUpdate {
  id: string;
  owner: string;
  task: string;
  /** 1 bis 2 000 Zeichen, getrimmt. */
  text: string;
  /** Anlagedatum; ändert sich beim Bearbeiten nicht. Beim Undo nach Löschen sendet die App es mit. */
  written_at: string;
  created: string;
  updated: string;
}

/** Fortschritt einer Checklist: erledigte und alle Punkte. */
export interface ChecklistProgress {
  done: number;
  total: number;
}

// Vorgabe M3 (Issue #27): die Tests in checklist.test.ts legen das Verhalten fest, M3.2 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M3.2)', { cause: args });
}

/**
 * Die Checklist einer Task aus einer Liste beliebiger Punkte: nur die Punkte dieser Task, nach
 * `position` aufsteigend; bei gleicher Position der früher angelegte zuerst, dann nach `id`.
 */
export function checklistOf(items: readonly ChecklistItem[], taskId: string): ChecklistItem[] {
  return notImplemented(items, taskId);
}

/** Erledigte und alle Punkte der Task (Spec M3, User Story 8: „2/5“). */
export function checklistProgress(
  items: readonly ChecklistItem[],
  taskId: string,
): ChecklistProgress {
  return notImplemented(items, taskId);
}

/**
 * „2/5“ in der Aufgabenzeile: nur an offenen Tasks mit mindestens einem Punkt, sonst `null`
 * (Spec M3, User Story 8).
 */
export function rowProgress(task: Task, items: readonly ChecklistItem[]): ChecklistProgress | null {
  return notImplemented(task, items);
}

/**
 * In progress (GLOSSARY.md): offene Task mit mindestens einem abgehakten Punkt. Nie gespeichert;
 * Note und Progress updates zählen nicht. Erledigte Tasks sind nie In progress.
 */
export function isInProgress(task: Task, items: readonly ChecklistItem[]): boolean {
  return notImplemented(task, items);
}

/**
 * Neue `position` für den Punkt, der in der sortierten Checklist `list` von Stelle `from` an
 * Stelle `to` (Stelle danach) gezogen wird: an den Anfang = position des ersten − 1, ans Ende =
 * position des letzten + 1, sonst genau die Mitte zwischen den neuen Nachbarn. Unverändert, wenn
 * `from === to`. Nur dieser eine Punkt ändert sich (Reorder, GLOSSARY.md).
 */
export function positionForReorder(
  list: readonly ChecklistItem[],
  from: number,
  to: number,
): number {
  return notImplemented(list, from, to);
}

/** Die Progress updates einer Task, neueste oben (nach `written_at`, dann `id` absteigend). */
export function progressUpdatesOf(
  updates: readonly ProgressUpdate[],
  taskId: string,
): ProgressUpdate[] {
  return notImplemented(updates, taskId);
}

/**
 * Hat die Task eine Note, die in der Task view erscheint? Eine Note nur aus Leerraum (Leerzeichen,
 * Tabulatoren, Zeilenumbrüche) zählt als leer (Spec M3, User Story 1).
 */
export function hasNote(task: Task): boolean {
  return notImplemented(task);
}
