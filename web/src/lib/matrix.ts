import { oldestFirst } from './order';
import type { Task } from './tasks';
import { isOpen } from './workset';

/**
 * Matrix (Spec M10, Stories 19 bis 23; GLOSSARY.md, Matrix und Quadrant). Die Regeln des Servers legt
 * server/m10_matrix_test.go fest. Eine Card merkt sich nur ihren Quadrant; ob sie zu sehen ist, wird hier abgeleitet.
 *
 * `data` sind alle Matrizen des Nutzers mit ihren Cards. `undefined` heißt: noch nicht vollständig geladen oder
 * Ladefehler. Dann gibt es keine Matrizen, und alles andere sieht aus wie ohne.
 */

/** Namen der Collections, wie in `server/migrations`. */
export const matricesCollection = 'matrices';
export const matrixCardsCollection = 'matrix_cards';

/** Die vier Felder in der Reihenfolge, in der sie zu sehen sind (DESIGN.md 8.9), wie der Server sie nennt. */
export const QUADRANTS = ['do_first', 'plan', 'squeeze_in', 'maybe_never'] as const;
export type Quadrant = (typeof QUADRANTS)[number];

/** Eine Matrix, wie der Server sie liefert. */
export interface Matrix {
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

/** Eine Card auf einer Matrix, wie der Server sie liefert. */
export interface MatrixCard {
  id: string;
  owner: string;
  matrix: string;
  task: string;
  quadrant: Quadrant;
  /** Reihenfolge aller Cards der Matrix, über die Felder hinweg. Setzt nur der Server. */
  position: number;
  created: string;
  updated: string;
}

export interface MatrixData {
  matrices: readonly Matrix[];
  cards: readonly MatrixCard[];
}

/** Ein Feld mit den Cards, die gerade darin zu sehen sind. */
export interface MatrixQuadrant {
  quadrant: Quadrant;
  cards: { card: MatrixCard; task: Task }[];
}

/** Wo eine Task auf einer Matrix liegt, für „Prioritäten · Plan“ in den Details. */
export interface MatrixPlace {
  matrix: Matrix;
  quadrant: Quadrant;
}
function visible(task: Task | undefined, matrix: Matrix): task is Task {
  return !!task && isOpen(task) && task.project === matrix.project;
}
/**
 * Die Matrix, wie sie zu sehen ist: immer alle vier Felder in der Reihenfolge von `QUADRANTS`, darin die Cards nach
 * `position`. Erledigte Tasks und die im Trash fehlen, ebenso solche, die `tasks` (noch) nicht enthält oder die inzwischen
 * in einem anderen Project liegen. Gibt es die Matrix nicht, ist die Liste leer.
 */
export function matrixQuadrantsOf(
  data: MatrixData | undefined,
  tasks: readonly Task[],
  matrixId: string,
): MatrixQuadrant[] {
  const matrix = data?.matrices.find((m) => m.id === matrixId);
  if (!data || !matrix) return [];
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const cards = data.cards
    .filter((card) => card.matrix === matrixId)
    .sort((a, b) => a.position - b.position)
    .flatMap((card) => {
      const task = byId.get(card.task);
      return visible(task, matrix) ? [{ card, task }] : [];
    });
  return QUADRANTS.map((quadrant) => ({
    quadrant,
    cards: cards.filter(({ card }) => card.quadrant === quadrant),
  }));
}

/**
 * Alle Plätze einer Task, früher angelegte Matrizen zuerst (bei gleicher Zeit nach `id`). Eine erledigte hat keinen: Sie ist
 * auf der Matrix nicht zu sehen.
 */
export function matrixPlacesOf(data: MatrixData | undefined, task: Task): MatrixPlace[] {
  return [...(data?.matrices ?? [])].sort(oldestFirst).flatMap((matrix) => {
    const card = data?.cards.find((c) => c.matrix === matrix.id && c.task === task.id);
    return card && visible(task, matrix) ? [{ matrix, quadrant: card.quadrant }] : [];
  });
}

/**
 * Die Auswahl unter `Add task`, mit denselben Regeln wie am Board (`addTaskChoicesOf`): offene Tasks, die noch nicht auf dieser
 * Matrix liegen, aus ihrem Project und danach die ohne Project, je früher angelegt zuerst. `search` engt ein.
 */
export function matrixChoicesOf(
  data: MatrixData | undefined,
  tasks: readonly Task[],
  matrixId: string,
  search: string,
): Task[] {
  const matrix = data?.matrices.find((m) => m.id === matrixId);
  if (!data || !matrix) return [];
  const present = new Set(data.cards.filter((c) => c.matrix === matrixId).map((c) => c.task));
  const term = search.trim().toLowerCase();
  return tasks
    .filter(
      (task) =>
        isOpen(task) &&
        (!task.project || task.project === matrix.project) &&
        !present.has(task.id) &&
        task.title.toLowerCase().includes(term),
    )
    .sort((a, b) => Number(!a.project) - Number(!b.project) || oldestFirst(a, b));
}
