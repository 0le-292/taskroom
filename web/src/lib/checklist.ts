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
   * (`positionForReorder`). Beim Undo gilt die alte Position oder, falls belegt, die Stelle
   * direkt davor (`positionForUndo`).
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

// Match the database order for IDs and fixed-width timestamps on every device.
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Die Checklist einer Task aus einer Liste beliebiger Punkte: nur die Punkte dieser Task, nach
 * `position` aufsteigend; bei gleicher Position der früher angelegte zuerst, dann nach `id`.
 */
export function checklistOf(items: readonly ChecklistItem[], taskId: string): ChecklistItem[] {
  return items
    .filter((item) => item.task === taskId)
    .sort(
      (a, b) => a.position - b.position || compare(a.created, b.created) || compare(a.id, b.id),
    );
}

/** Erledigte und alle Punkte der Task (Spec M3, User Story 8: „2/5“). */
export function checklistProgress(
  items: readonly ChecklistItem[],
  taskId: string,
): ChecklistProgress {
  let done = 0;
  let total = 0;
  for (const item of items) {
    if (item.task !== taskId) continue;
    total++;
    if (item.done) done++;
  }
  return { done, total };
}

/**
 * „2/5“ in der Aufgabenzeile: nur an offenen Tasks mit mindestens einem Punkt, sonst `null`
 * (Spec M3, User Story 8).
 */
export function rowProgress(task: Task, items: readonly ChecklistItem[]): ChecklistProgress | null {
  if (task.status !== 'open') return null;
  const progress = checklistProgress(items, task.id);
  return progress.total > 0 ? progress : null;
}

/**
 * In progress (GLOSSARY.md): offene Task mit mindestens einem abgehakten Punkt. Nie gespeichert;
 * Note und Progress updates zählen nicht. Erledigte Tasks sind nie In progress.
 */
export function isInProgress(task: Task, items: readonly ChecklistItem[]): boolean {
  return task.status === 'open' && items.some((item) => item.task === task.id && item.done);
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
  const target = list[to];
  if (!list[from] || !target) throw new RangeError('Invalid checklist index');
  if (from === to) return target.position;
  if (to === 0) return target.position - 1;
  if (to === list.length - 1) return target.position + 1;

  // Reordering downwards inserts after the target, upwards before it.
  const neighbor = list[from < to ? to + 1 : to - 1];
  if (!neighbor) throw new RangeError('Invalid checklist index');
  return (target.position + neighbor.position) / 2;
}

/** Undo a deleted item using the current checklist, including any later additions. */
export function positionForUndo(items: readonly ChecklistItem[], deleted: ChecklistItem): number {
  const list = checklistOf(items, deleted.task);
  const occupied = list.findIndex(
    (item) => item.id !== deleted.id && item.position === deleted.position,
  );
  if (occupied === -1) return deleted.position;

  // Reordering from the end to this index inserts before the first item at the old position.
  return positionForReorder([...list, deleted], list.length, occupied);
}

/** Die Progress updates einer Task, neueste oben (nach `written_at`, dann `id` absteigend). */
export function progressUpdatesOf(
  updates: readonly ProgressUpdate[],
  taskId: string,
): ProgressUpdate[] {
  return updates
    .filter((update) => update.task === taskId)
    .sort((a, b) => compare(b.written_at, a.written_at) || compare(b.id, a.id));
}

/**
 * Hat die Task eine Note, die in der Task view erscheint? Eine Note nur aus Leerraum (Leerzeichen,
 * Tabulatoren, Zeilenumbrüche) zählt als leer (Spec M3, User Story 1).
 */
export function hasNote(task: Task): boolean {
  return task.note.trim() !== '';
}
