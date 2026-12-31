import { ClientResponseError } from 'pocketbase';

import { toTimestamp } from './format';
import type { Area, Project, Task } from './tasks';

/** Was die Aktionen von der Schnittstelle brauchen; im Betrieb PocketBase (`pbBackend`). */
export interface TaskBackend {
  create(data: NewTask, signal?: AbortSignal): Promise<Task>;
  getOne(id: string, signal?: AbortSignal): Promise<Task>;
  update(id: string, patch: TaskPatch, signal?: AbortSignal): Promise<Task>;
}

export interface NewTask {
  id: string;
  owner: string;
  project?: string;
  title: string;
}

/** Felder, die die App aendert. Zeitstempel bestimmt der Server (server/hooks.go). */
export type TaskPatch = Partial<
  Pick<
    Task,
    | 'title'
    | 'status'
    | 'deleted_at'
    | 'availability'
    | 'area'
    | 'project'
    | 'snooze_date'
    | 'inbox_at'
    | 'today_mark'
    | 'note'
    | 'due_date'
    | 'repeat'
    | 'show_in_inbox'
  >
> & {
  /**
   * Die Texte, auf denen `note` aufbaut: der gespeicherte und eigene, die schon angekommen sein
   * können. Ist keiner davon gespeichert, weist der Server ab (409).
   */
  note_bases?: string[];
};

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

/** Gegenaktion für die Anzeige. Nach Complete entscheidet undo-complete am Server. */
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
export async function captureTask(
  backend: TaskBackend,
  task: NewTask,
  signal?: AbortSignal,
): Promise<Task> {
  try {
    return await backend.create(task, signal);
  } catch (error) {
    if (!isDuplicateId(error)) {
      throw error;
    }
    let existing: Task;
    try {
      existing = await backend.getOne(task.id, signal);
    } catch {
      throw error;
    }
    const title = task.title.trim();
    return existing.title === title ? existing : backend.update(task.id, { title }, signal);
  }
}

/** Ein gewählter Tag `YYYY-MM-DD` für Pick date. */
export type PickedDate = `${number}-${number}-${number}`;

/** Wahl beim Snooze (GLOSSARY.md, Snooze); den Rückkehrtag rechnet der Server aus. */
export type SnoozeChoice = 'tomorrow' | 'next_week' | PickedDate;

/** Aktionen unter Move mit Undo (Spec M2, User Story 16), benannt nach der Availability danach. */
export type UndoableMove = 'waiting' | 'snoozed';

/** Ziel einer Zuordnung unter Move: ein Project, nur eine Area oder keine Zuordnung. */
export type AssignTarget = { project: Project } | { area: Area } | 'none';

/** Waiting setzen. */
export function waitPatch(): TaskPatch {
  return { availability: 'waiting' };
}

/** Zurückstellen. */
export function snoozePatch(choice: SnoozeChoice): TaskPatch {
  return { availability: 'snoozed', snooze_date: choice };
}

/** Back to inbox von Hand: die Task kommt oben in die Inbox. */
export function backToInboxPatch(): TaskPatch {
  return { availability: 'available' };
}

/**
 * Undo von Waiting oder Snooze: zurück an die alte Stelle der Inbox, mit dem Stern von vorher.
 * `before` ist die Task, wie sie vor der Aktion war.
 */
export function undoMovePatch(before: Task): TaskPatch {
  return {
    availability: 'available',
    inbox_at: before.inbox_at,
    today_mark: before.today_mark,
  };
}

/** Steht die Task noch so da, wie Waiting bzw. Snooze sie hinterlassen hat? Nur dann greift Undo. */
export function undoMoveApplies(task: Task | undefined, action: UndoableMove): boolean {
  return task?.status === 'open' && task.deleted_at === '' && task.availability === action;
}

/** Today mark setzen oder entfernen. */
export function todayMarkPatch(on: boolean): TaskPatch {
  return { today_mark: on ? 'today' : '' };
}

/** Area oder Project zuordnen oder die Zuordnung entfernen. */
export function assignPatch(target: AssignTarget): TaskPatch {
  if (target === 'none') {
    return { area: '', project: '' };
  }
  if ('project' in target) {
    return { project: target.project.id };
  }
  return { area: target.area, project: '' };
}
