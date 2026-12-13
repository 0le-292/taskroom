import { ClientResponseError } from 'pocketbase';

import { toTimestamp } from './format';
import type { Task } from './tasks';

/** Was die Aktionen von der Schnittstelle brauchen; im Betrieb PocketBase (`pbBackend`). */
export interface TaskBackend {
  create(data: NewTask): Promise<Task>;
  getOne(id: string): Promise<Task>;
  update(id: string, patch: TaskPatch): Promise<Task>;
}

export interface NewTask {
  id: string;
  owner: string;
  title: string;
}

/** Felder, die die App aendert. Zeitstempel bestimmt der Server (server/hooks.go). */
export type TaskPatch = Partial<Pick<Task, 'title' | 'status' | 'deleted_at'>>;

/** Aktionen mit Undo (GLOSSARY.md, Undo) und ihre Gegenstuecke. */
export type TaskAction = 'complete' | 'reopen' | 'delete' | 'restore';

/**
 * Die Aenderung einer Aktion: genau ein Feld genau einer Task (ADR 0003). Fuer Delete sendet die
 * App irgendeinen Zeitpunkt als Zeichen "in den Trash"; den gespeicherten Wert setzt der Server.
 */
export function patchFor(action: TaskAction): TaskPatch {
  switch (action) {
    case 'complete':
      return { status: 'done' };
    case 'reopen':
      return { status: 'open' };
    case 'delete':
      return { deleted_at: toTimestamp(new Date()) };
    case 'restore':
      return { deleted_at: '' };
  }
}

/** Aktionen, die Undo anbieten (GLOSSARY.md, Undo); beide nehmen die Task aus der Inbox. */
export type UndoableAction = 'complete' | 'delete';

export function isUndoable(action: TaskAction): action is UndoableAction {
  return action === 'complete' || action === 'delete';
}

/** Undo nach Complete ist Reopen, nach Delete Restore – nie ein frueherer Gesamtzustand. */
export function undoPatchFor(action: UndoableAction): TaskPatch {
  return patchFor(action === 'complete' ? 'reopen' : 'restore');
}

/**
 * Steht die Task noch so da, wie die Aktion sie hinterlassen hat? Nur dann nimmt Undo sie zurueck;
 * wurde sie inzwischen anders geaendert (z. B. schon wieder geoeffnet), aendert Undo nichts (Spec M1).
 */
export function undoApplies(task: Task | undefined, action: UndoableAction): boolean {
  if (task === undefined) {
    return false;
  }
  return action === 'complete'
    ? task.status === 'done' && task.deleted_at === ''
    : task.deleted_at !== '';
}

const idAlphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
const idLength = 15;

/** Neue Task-ID im Format von PocketBase, in der App vergeben (ADR 0002). */
export function newTaskId(): string {
  let id = '';
  while (id.length < idLength) {
    for (const byte of crypto.getRandomValues(new Uint8Array(idLength))) {
      // 252 ist das groesste Vielfache von 36 unter 256: Werte darueber verteilten ungleich.
      if (byte < 252 && id.length < idLength) {
        id += idAlphabet.charAt(byte % idAlphabet.length);
      }
    }
  }
  return id;
}

/** Meldet der Server beim Anlegen "ID existiert schon"? */
function isDuplicateId(error: unknown): boolean {
  return (
    error instanceof ClientResponseError &&
    error.status === 400 &&
    typeof (error.response as { data?: { id?: unknown } }).data?.id === 'object'
  );
}

/**
 * Erfasst eine Task mit der ID aus der App. Wiederholbar: Kam die erste Antwort wegen eines
 * Netzfehlers nicht an, meldet der Server beim zweiten Senden "ID existiert schon". Ist die Task
 * dann lesbar (also die eigene), gilt das als Erfolg; ein inzwischen geaenderter Titel wird
 * nachgetragen. Es entsteht nie eine zweite Task (Spec M1, User Story 9).
 */
export async function captureTask(backend: TaskBackend, task: NewTask): Promise<Task> {
  try {
    return await backend.create(task);
  } catch (error) {
    if (!isDuplicateId(error)) {
      throw error;
    }
    let existing: Task;
    try {
      existing = await backend.getOne(task.id);
    } catch {
      throw error;
    }
    const title = task.title.trim();
    return existing.title === title ? existing : backend.update(task.id, { title });
  }
}
