import { DAY_MS, parseTimestamp } from './format';
import type { Area, Task } from './tasks';

/**
 * Der Arbeitsbestand der App: eine Liste aller Tasks, die die Oberflaeche gerade braucht (offen,
 * kuerzlich erledigt, im Trash). Inbox, Done list und Trash werden daraus abgeleitet, nie getrennt
 * gespeichert. So bringt Restore eine Task ohne gemerkten Ort zurueck (ADR 0003), und eine
 * Aenderung trifft immer genau eine Task.
 */

/** Wie lange eine erledigte Task in der Done list steht (GLOSSARY.md, Done list). */
export const DONE_LIST_DAYS = 7;

/**
 * Wo eine Task erscheint. Ab M2 haben wartende und zurückgestellte Tasks eigene Gruppen
 * (Spec M2, User Stories 11 und 13).
 */
export type Place = 'inbox' | 'waiting' | 'snoozed' | 'done' | 'trash' | 'none';

/** Beginn des Zeitraums der Done list. */
export function doneListStart(now: Date): Date {
  return new Date(now.getTime() - DONE_LIST_DAYS * DAY_MS);
}

/** Wo eine Task gerade erscheint. `none`: außerhalb des Arbeitsbestands. */
export function placeOf(task: Task, now: Date): Place {
  if (task.deleted_at !== '') {
    return 'trash';
  }
  if (task.status === 'done') {
    const completed = parseTimestamp(task.completed_at);
    return completed !== null && completed >= doneListStart(now) ? 'done' : 'none';
  }
  return task.availability === 'available' ? 'inbox' : task.availability;
}

function newestFirst(field: 'inbox_at' | 'completed_at' | 'deleted_at') {
  return (a: Task, b: Task): number => {
    if (a[field] !== b[field]) {
      return a[field] < b[field] ? 1 : -1;
    }
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  };
}

/** Inbox: zuletzt in die Inbox gekommen oben (Spec M2, User Story 14). */
export function inboxOf(tasks: readonly Task[], now: Date): Task[] {
  return tasks.filter((t) => placeOf(t, now) === 'inbox').sort(newestFirst('inbox_at'));
}

/** Done list: Tasks der letzten 7 Tage, zuletzt erledigte oben (User Story 19). */
export function doneListOf(tasks: readonly Task[], now: Date): Task[] {
  return tasks.filter((t) => placeOf(t, now) === 'done').sort(newestFirst('completed_at'));
}

/** All done includes completed Tasks outside the Workset and excludes Trash. */
export function allDoneOf(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => task.status === 'done' && task.deleted_at === '')
    .sort(newestFirst('completed_at'));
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

/**
 * Der Workset und dazu die länger erledigten Tasks, jede einmal. Die Fassung im Workset geht vor: Während einer Aktualisierung ist sie
 * die neuere, auch wenn die Task inzwischen wieder offen ist oder im Trash liegt.
 */
export function withAllDone(tasks: readonly Task[], done: readonly Task[] = []): Task[] {
  return [...new Map([...done, ...tasks].map((task) => [task.id, task])).values()];
}

/** Aendert einzelne Felder genau einer Task. Unbekannte ID: unveraendert zurueck. */
export function patchTask(tasks: Task[], id: string, patch: Partial<Omit<Task, 'id'>>): Task[] {
  const current = tasks.find((t) => t.id === id);
  if (current === undefined) {
    return tasks;
  }
  return withTask(tasks, { ...current, ...patch });
}

/** Auswahl des Area filter (GLOSSARY.md): All oder eine der drei Areas. */
export type AreaFilter = 'all' | Area;

/**
 * Engt eine Liste auf den Area filter ein. Unter `all` alles, sonst nur Tasks genau dieser Area;
 * Tasks ohne Area erscheinen nur unter `all` (Spec M2, User Story 9).
 */
export function byArea(tasks: readonly Task[], filter: AreaFilter): Task[] {
  return tasks.filter((task) => filter === 'all' || task.area === filter);
}

export function isOpen(task: Task): boolean {
  return task.status === 'open' && task.deleted_at === '';
}

/** Gruppe Waiting: offene wartende Tasks außerhalb des Trash. */
export function waitingOf(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => isOpen(task) && task.availability === 'waiting');
}

/** Gruppe Snoozed: offene zurückgestellte Tasks außerhalb des Trash, nächster Rückkehrtag oben. */
export function snoozedOf(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => isOpen(task) && task.availability === 'snoozed')
    .sort((a, b) => a.snooze_date.localeCompare(b.snooze_date));
}

/** Project view: alle offenen Tasks des Project außerhalb des Trash, auch waiting und snoozed. */
export function projectViewOf(tasks: readonly Task[], projectId: string): Task[] {
  return tasks.filter((task) => isOpen(task) && task.project === projectId);
}

/**
 * Today mark ist nur an offenen, verfügbaren Tasks außerhalb des Trash möglich, ab M5 nicht an
 * blockierten (`blocked`: Ergebnis von `isBlocked`).
 */
export function canMarkToday(task: Task, blocked = false): boolean {
  return !blocked && isOpen(task) && task.availability === 'available';
}

/** Der gespeicherte Stern bleibt an einer blockierten Task erhalten, ist aber ausgeblendet (Spec M5, Story 10). */
export function showsTodayMark(task: Task, blocked = false): boolean {
  return canMarkToday(task, blocked) && task.today_mark !== '';
}
