import type { Task } from './tasks';
import { berlinToday } from './format';
import { byArea, inboxOf, isOpen, snoozedOf, waitingOf, type AreaFilter } from './workset';

/**
 * Blockierte Aufgaben (Spec M5; GLOSSARY.md, Blocked und Blocker). Die Regeln des Servers legen
 * server/m5_*_test.go fest. Blocked wird nie gespeichert, sondern hier abgeleitet (ADR 0003, Nachtrag).
 *
 * `tasks` ist überall der ganze Workset, nicht schon nach Area oder Project gefiltert. Ein Blocker,
 * der darin fehlt, ist länger erledigt und hält nicht auf. `links` sind alle Verbindungen des Nutzers;
 * `undefined` heißt: noch nicht geladen oder Ladefehler. Dann gilt keine Task als blockiert, damit
 * keine verschwindet.
 */

/** Name der Collection der Verbindungen, wie in `server/migrations`. */
export const blockersCollection = 'blockers';

/** Eine Verbindung „Blocked by“, wie der Server sie liefert. Unveränderlich: nur anlegen und entfernen. */
export interface BlockedBy {
  /** Vergibt die App (ADR 0002). */
  id: string;
  /** Eigentümer beider Tasks. */
  owner: string;
  /** Die blockierte Task. */
  task: string;
  /** Die Task, die aufhält. */
  blocker: string;
  created: string;
}

/**
 * Zeigt die Task gerade Blocked? Offen, verfügbar, außerhalb des Trash und mindestens ein offener
 * Blocker außerhalb des Trash. Waiting und Snoozed gehen vor (Spec M5, Stories 5, 6 und 9).
 */
export function isBlocked(
  task: Task,
  tasks: readonly Task[],
  links: readonly BlockedBy[] | undefined,
): boolean {
  return (
    isOpen(task) &&
    task.availability === 'available' &&
    openBlockers(task.id, tasks, links).length > 0
  );
}

/** Die Gruppen der offenen Tasks in der Sidebar. */
export interface OpenGroups {
  inbox: Task[];
  blocked: Task[];
  waiting: Task[];
  snoozed: Task[];
}

/**
 * Verteilt alle offenen Tasks außerhalb des Trash, die zum Area filter passen; jede steht in genau
 * einer Gruppe. Inbox, Waiting und Snoozed sortiert wie `inboxOf`, `waitingOf` und `snoozedOf`,
 * Blocked wie in `projectStepsOf`.
 */
export function openGroupsOf(
  tasks: readonly Task[],
  links: readonly BlockedBy[] | undefined,
  filter: AreaFilter,
): OpenGroups {
  const shown = byArea(tasks, filter);
  const available = inboxOf(shown, new Date());
  const blocked = available.filter((t) => isBlocked(t, tasks, links));
  return {
    inbox: available.filter((t) => !blocked.includes(t)),
    blocked: ordered(blocked, tasks, links),
    waiting: waitingOf(shown),
    snoozed: snoozedOf(shown),
  };
}

/**
 * Die offenen Schritte der Project view: machbare, Blocked, Waiting, Snoozed (Spec M5, Stories 14 und
 * 15). In jedem dieser Teile gilt: früher angelegt zuerst. Unter den blockierten steht außerdem keine
 * über einer blockierten, die sie aufhält, auch nicht über mehrere Schritte.
 */
export function projectStepsOf(
  tasks: readonly Task[],
  links: readonly BlockedBy[] | undefined,
  projectId: string,
): Task[] {
  const own = tasks.filter((t) => isOpen(t) && t.project === projectId).sort(byCreated);
  const blocked = own.filter((t) => isBlocked(t, tasks, links));
  return [
    ...own.filter((t) => t.availability === 'available' && !blocked.includes(t)),
    ...ordered(blocked, tasks, links),
    ...own.filter((t) => t.availability === 'waiting'),
    ...own.filter((t) => t.availability === 'snoozed'),
  ];
}

/** „Blocked by Grundriss ausmessen +1“: Titel eines Blockers und die Zahl der weiteren offenen. */
export interface BlockedLabel {
  title: string;
  more: number;
}

/**
 * Was die Zeile einer blockierten Task zeigt; `null`, wenn sie nicht Blocked ist (`isBlocked`). Genannt
 * wird der offene Blocker, dessen Verbindung zuerst angelegt wurde.
 */
export function blockedLabel(
  task: Task,
  tasks: readonly Task[],
  links: readonly BlockedBy[] | undefined,
): BlockedLabel | null {
  if (!isBlocked(task, tasks, links)) return null;
  const all = openBlockers(task.id, tasks, links);
  return { title: all[0]?.title ?? '', more: all.length - 1 };
}

/** „blocks 1 due today“ bzw. „blocks 1 overdue“. */
export interface BlocksDueLabel {
  kind: 'today' | 'overdue';
  count: number;
}

/**
 * Hinweis an jeder offenen Task, die heute fällige oder überfällige offene Tasks aufhält, auch über
 * mehrere offene Schritte (Spec M5, Story 13). Gibt es überfällige, zählen nur diese. Jede fällige Task
 * zählt einmal, auch wenn mehrere Wege zu ihr führen; das eigene Due date zählt nicht mit.
 */
export function blocksDueLabel(
  task: Task,
  tasks: readonly Task[],
  links: readonly BlockedBy[] | undefined,
  now: Date,
): BlocksDueLabel | null {
  if (!isOpen(task)) return null;
  const held = heldUp(task.id, tasks, links);
  const today = berlinToday(now);
  const due = tasks.filter((t) => held.has(t.id) && t.id !== task.id && t.due_date !== '');
  const overdue = due.filter((t) => t.due_date < today).length;
  if (overdue > 0) return { kind: 'overdue', count: overdue };
  const count = due.filter((t) => t.due_date === today).length;
  return count > 0 ? { kind: 'today', count } : null;
}

/** Ein Eintrag in der Auswahl der Blocker. */
export interface BlockerChoice {
  task: Task;
  /** Gesperrt mit „Would create a loop“. */
  loop: boolean;
}

/**
 * Die Auswahl unter `Add` (Spec M5, Story 2): offene Tasks desselben Project, früher angelegt zuerst,
 * ohne die Task selbst und ohne schon gewählte. `search` engt wie die Search auf Titel ein, die den Text
 * enthalten, ohne Groß- und Kleinschreibung; leer zeigt alles. Kreise zählen wie am Server auch über
 * erledigte und gelöschte Tasks und solche außerhalb des Workset. Nur mit geladenen Verbindungen.
 */
export function blockerChoicesOf(
  task: Task,
  tasks: readonly Task[],
  links: readonly BlockedBy[],
  search: string,
): BlockerChoice[] {
  if (task.project === '') return [];
  const chosen = new Set(links.filter((l) => l.task === task.id).map((l) => l.blocker));
  const after = reach(task.id, (id) => links.filter((l) => l.blocker === id).map((l) => l.task));
  const term = search.trim().toLowerCase();
  return tasks
    .filter((t) => isOpen(t) && t.project === task.project && t.id !== task.id && !chosen.has(t.id))
    .filter((t) => t.title.toLowerCase().includes(term))
    .sort(byCreated)
    .map((t) => ({ task: t, loop: after.has(t.id) }));
}

/**
 * Wie viele Verbindungen ein Move in dieses Project (`''`: in keines) entfernt, für „Removes 2 “Blocked
 * by” links“ (Spec M5, Story 17). Beide Richtungen, auch zu erledigten und gelöschten Tasks; 0, wenn das
 * Project gleich bleibt. Nur mit geladenen Verbindungen.
 */
export function removedByMove(
  task: Task,
  links: readonly BlockedBy[],
  projectId: string,
): number {
  if (projectId === task.project) return 0;
  return links.filter((l) => l.task === task.id || l.blocker === task.id).length;
}

function byCreated(a: Task, b: Task): number {
  return a.created.localeCompare(b.created) || a.id.localeCompare(b.id);
}

function openBlockers(id: string, tasks: readonly Task[], links: readonly BlockedBy[] | undefined) {
  return (links ?? [])
    .filter((l) => l.task === id)
    .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))
    .flatMap((l) => tasks.filter((t) => t.id === l.blocker && isOpen(t)));
}

function reach(start: string, next: (id: string) => string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [start];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const n of next(id)) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen;
}

function heldUp(id: string, tasks: readonly Task[], links: readonly BlockedBy[] | undefined) {
  return reach(id, (x) =>
    (links ?? [])
      .filter((l) => l.blocker === x && tasks.some((t) => t.id === l.task && isOpen(t)))
      .map((l) => l.task),
  );
}

function ordered(blocked: Task[], tasks: readonly Task[], links: readonly BlockedBy[] | undefined) {
  const rest = [...blocked].sort(byCreated);
  const held = new Map(rest.map((t) => [t.id, heldUp(t.id, tasks, links)]));
  const out: Task[] = [];
  while (rest.length > 0) {
    const i = rest.findIndex((t) => !rest.some((o) => o !== t && held.get(o.id)?.has(t.id)));
    out.push(...rest.splice(Math.max(i, 0), 1));
  }
  return out;
}
