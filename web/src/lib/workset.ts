import { parseTimestamp } from './format';
import type { Task } from './tasks';

/**
 * Der Arbeitsbestand der App: eine Liste aller Tasks, die die Oberflaeche gerade braucht (offen,
 * kuerzlich erledigt, im Trash). Inbox, Done list und Trash werden daraus abgeleitet, nie getrennt
 * gespeichert. So bringt Restore eine Task ohne gemerkten Ort zurueck (ADR 0003), und eine
 * Aenderung trifft immer genau eine Task.
 */

/** Wie lange eine erledigte Task in der Done list steht (GLOSSARY.md, Done list). */
export const DONE_LIST_DAYS = 7;

const dayMs = 24 * 60 * 60 * 1000;

export type Place = 'inbox' | 'done' | 'trash' | 'none';

/** Beginn des Zeitraums der Done list. */
export function doneListStart(now: Date): Date {
  return new Date(now.getTime() - DONE_LIST_DAYS * dayMs);
}

/** Wo eine Task gerade erscheint. `none`: weder Inbox noch Done list noch Trash. */
export function placeOf(task: Task, now: Date): Place {
  if (task.deleted_at !== '') {
    return 'trash';
  }
  if (task.status === 'done') {
    const completed = parseTimestamp(task.completed_at);
    return completed !== null && completed >= doneListStart(now) ? 'done' : 'none';
  }
  return task.availability === 'available' ? 'inbox' : 'none';
}

function newestFirst(field: 'created' | 'completed_at' | 'deleted_at') {
  return (a: Task, b: Task): number => {
    if (a[field] !== b[field]) {
      return a[field] < b[field] ? 1 : -1;
    }
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  };
}

/** Inbox: neueste Task oben (Spec M1, User Story 10). */
export function inboxOf(tasks: readonly Task[], now: Date): Task[] {
  return tasks.filter((t) => placeOf(t, now) === 'inbox').sort(newestFirst('created'));
}

/** Done list: Tasks der letzten 7 Tage, zuletzt erledigte oben (User Story 19). */
export function doneListOf(tasks: readonly Task[], now: Date): Task[] {
  return tasks.filter((t) => placeOf(t, now) === 'done').sort(newestFirst('completed_at'));
}

/** Trash: zuletzt geloeschte oben. */
export function trashOf(tasks: readonly Task[]): Task[] {
  return tasks.filter((t) => t.deleted_at !== '').sort(newestFirst('deleted_at'));
}

/** Setzt die Fassung einer Task ein (z. B. die Antwort des Servers); andere bleiben unberuehrt. */
export function withTask(tasks: Task[], task: Task): Task[] {
  const index = tasks.findIndex((t) => t.id === task.id);
  if (index === -1) {
    return [...tasks, task];
  }
  const next = [...tasks];
  next[index] = task;
  return next;
}

/** Aendert einzelne Felder genau einer Task. Unbekannte ID: unveraendert zurueck. */
export function patchTask(tasks: Task[], id: string, patch: Partial<Omit<Task, 'id'>>): Task[] {
  const current = tasks.find((t) => t.id === id);
  if (current === undefined) {
    return tasks;
  }
  return withTask(tasks, { ...current, ...patch });
}
