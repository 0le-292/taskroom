import type { Task } from './tasks';
import type { AreaFilter } from './workset';

/**
 * Blockierte Aufgaben (Spec M5; GLOSSARY.md, Blocked und Blocker). Die Regeln des Servers legen
 * server/m5_*_test.go fest. Blocked wird nie gespeichert, sondern hier abgeleitet (ADR 0003, Nachtrag).
 *
 * `tasks` ist überall der ganze Workset, nicht schon nach Area oder Project gefiltert. Ein Blocker,
 * der darin fehlt, ist länger erledigt und hält nicht auf. `blockedBy` sind alle Verbindungen des Nutzers;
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

// Vorgabe M5 (Issue #52): die Tests in blockers.test.ts legen das Verhalten fest, M5.2 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M5.2)', { cause: args });
}

/**
 * Zeigt die Task gerade Blocked? Offen, verfügbar, außerhalb des Trash und mindestens ein offener
 * Blocker außerhalb des Trash. Waiting und Snoozed gehen vor (Spec M5, Stories 5, 6 und 9).
 */
export function isBlocked(
  task: Task,
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[] | undefined,
): boolean {
  return notImplemented(task, tasks, blockedBy);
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
  blockedBy: readonly BlockedBy[] | undefined,
  filter: AreaFilter,
): OpenGroups {
  return notImplemented(tasks, blockedBy, filter);
}

/**
 * Die offenen Schritte der Project view: machbare, Blocked, Waiting, Snoozed (Spec M5, Stories 14 und
 * 15). In jedem dieser Teile gilt: früher angelegt zuerst. Unter den blockierten steht außerdem keine
 * über einer blockierten, die sie aufhält, auch nicht über mehrere Schritte; dafür rückt eine Task nur so
 * weit nach unten wie nötig, die anderen behalten ihren Platz. Ein Blocker unter Waiting oder Snoozed
 * steht weiter unten als sie.
 */
export function projectStepsOf(
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[] | undefined,
  projectId: string,
): Task[] {
  return notImplemented(tasks, blockedBy, projectId);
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
  blockedBy: readonly BlockedBy[] | undefined,
): BlockedLabel | null {
  return notImplemented(task, tasks, blockedBy);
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
  blockedBy: readonly BlockedBy[] | undefined,
  now: Date,
): BlocksDueLabel | null {
  return notImplemented(task, tasks, blockedBy, now);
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
 * enthalten, ohne Groß- und Kleinschreibung und Leerzeichen am Rand; leer zeigt alles. Kreise zählen wie am Server auch über
 * erledigte und gelöschte Tasks und solche außerhalb des Workset. Nur mit geladenen Verbindungen.
 */
export function blockerChoicesOf(
  task: Task,
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[],
  search: string,
): BlockerChoice[] {
  return notImplemented(task, tasks, blockedBy, search);
}

/**
 * Wie viele Verbindungen ein Move in dieses Project (`''`: in keines) entfernt, für „Removes 2 “Blocked
 * by” links“ (Spec M5, Story 17). Beide Richtungen, auch zu erledigten und gelöschten Tasks; 0, wenn das
 * Project gleich bleibt. Nur mit geladenen Verbindungen.
 */
export function removedByMove(
  task: Task,
  blockedBy: readonly BlockedBy[],
  projectId: string,
): number {
  return notImplemented(task, blockedBy, projectId);
}
