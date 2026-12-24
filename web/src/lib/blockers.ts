import { berlinToday } from './format';
import { oldestFirst } from './order';
import type { Task } from './tasks';
import {
  type AreaFilter,
  byArea,
  inboxOf,
  isOpen,
  projectViewOf,
  snoozedOf,
  waitingOf,
} from './workset';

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

// The one place that decides which pairs hold a task up right now.
function openPairs(tasks: readonly Task[], blockedBy: readonly BlockedBy[] = []): BlockedBy[] {
  if (!blockedBy.length) return [];
  const open = new Set(tasks.filter(isOpen).map((task) => task.id));
  return blockedBy.filter((pair) => open.has(pair.task) && open.has(pair.blocker));
}

function stepsAfter(pairs: readonly BlockedBy[]): Map<string, string[]> {
  const after = new Map<string, string[]>();
  for (const { task, blocker } of pairs) {
    const steps = after.get(blocker) ?? [];
    steps.push(task);
    after.set(blocker, steps);
  }
  return after;
}

// Due dates follow only open steps. Loop detection follows every pair,
// including steps outside the Workset that could be reopened later.
function reachableFrom(id: string, pairs: readonly BlockedBy[]): Set<string> {
  const after = stepsAfter(pairs);
  const seen = new Set([id]);
  for (const step of seen) {
    for (const next of after.get(step) ?? []) seen.add(next);
  }
  seen.delete(id);
  return seen;
}

// Waiting and Snoozed take precedence, so such a task has none here.
function openPairsOf(
  task: Task,
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[] = [],
): BlockedBy[] {
  if (task.availability !== 'available') return [];
  return openPairs(
    tasks,
    blockedBy.filter((pair) => pair.task === task.id),
  );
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
  return openPairsOf(task, tasks, blockedBy).length > 0;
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
  const visible = byArea(tasks, filter);
  const pairs = openPairs(tasks, blockedBy);
  // Every task with an open blocker, including Waiting and Snoozed ones.
  // Only the available among them are Blocked.
  const held = new Set(pairs.map((pair) => pair.task));
  const available = inboxOf(visible, new Date());
  return {
    inbox: available.filter((task) => !held.has(task.id)),
    blocked: orderBlocked(visible, pairs, held),
    waiting: waitingOf(visible),
    snoozed: snoozedOf(visible),
  };
}

// Take the oldest eligible step each time. Waiting and Snoozed can
// connect two blocked steps, so pass through them as soon as possible
// without emitting them in the Blocked group.
function orderBlocked(tasks: Task[], pairs: BlockedBy[], held: Set<string>): Task[] {
  const after = stepsAfter(pairs);
  const remaining = new Map<string, number>();
  for (const { task, blocker } of pairs) {
    if (held.has(blocker)) remaining.set(task, (remaining.get(task) ?? 0) + 1);
  }
  const pending = tasks.filter((task) => held.has(task.id)).sort(oldestFirst);
  const ordered: Task[] = [];
  while (pending.length) {
    const ready = (task: Task) => !remaining.get(task.id);
    const hidden = pending.find((task) => task.availability !== 'available' && ready(task));
    const next = hidden ?? pending.find(ready);
    // Keep every task visible even if inconsistent data contains a loop.
    if (!next) return ordered.concat(pending.filter((task) => task.availability === 'available'));
    pending.splice(pending.indexOf(next), 1);
    if (!hidden) ordered.push(next);
    for (const id of after.get(next.id) ?? []) {
      remaining.set(id, (remaining.get(id) ?? 0) - 1);
    }
  }
  return ordered;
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
  const steps = projectViewOf(tasks, projectId);
  const { inbox, blocked, waiting, snoozed } = openGroupsOf(steps, blockedBy, 'all');
  return [
    ...inbox.sort(oldestFirst),
    ...blocked,
    ...waiting.sort(oldestFirst),
    ...snoozed.sort(oldestFirst),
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
  blockedBy: readonly BlockedBy[] | undefined,
): BlockedLabel | null {
  const pairs = openPairsOf(task, tasks, blockedBy).sort(oldestFirst);
  const blocker = tasks.find((step) => step.id === pairs[0]?.blocker);
  return blocker ? { title: blocker.title, more: pairs.length - 1 } : null;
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
  if (!isOpen(task) || !blockedBy?.some((pair) => pair.blocker === task.id)) return null;
  const reached = reachableFrom(task.id, openPairs(tasks, blockedBy));
  const today = berlinToday(now);
  let due = 0;
  let overdue = 0;
  for (const step of tasks) {
    if (!step.due_date || !reached.has(step.id)) continue;
    if (step.due_date < today) overdue++;
    if (step.due_date === today) due++;
  }
  if (overdue) return { kind: 'overdue', count: overdue };
  return due ? { kind: 'today', count: due } : null;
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
  if (!task.project) return [];
  const query = search.trim().toLowerCase();
  const chosen = blockedBy.filter((pair) => pair.task === task.id).map((pair) => pair.blocker);
  const excluded = new Set([task.id, ...chosen]);
  const loops = reachableFrom(task.id, blockedBy);
  return projectViewOf(tasks, task.project)
    .filter((step) => !excluded.has(step.id) && step.title.toLowerCase().includes(query))
    .sort(oldestFirst)
    .map((step) => ({ task: step, loop: loops.has(step.id) }));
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
  if (task.project === projectId) return 0;
  return blockedBy.filter((pair) => pair.task === task.id || pair.blocker === task.id).length;
}
