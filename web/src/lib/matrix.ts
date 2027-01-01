import { cardChoices } from './boards';
import type { Task } from './tasks';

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
  if (!matrix || !data) return [];
  const byId = new Map(
    tasks
      .filter((t) => t.project === matrix.project && !t.deleted_at && t.status === 'open')
      .map((t) => [t.id, t]),
  );
  const cards = data.cards
    .filter((c) => c.matrix === matrixId)
    .sort((a, b) => a.position - b.position);
  return QUADRANTS.map((quadrant) => ({
    quadrant,
    cards: cards.flatMap((card) => {
      const task = byId.get(card.task);
      return task && card.quadrant === quadrant ? [{ card, task }] : [];
    }),
  }));
}

/**
 * Alle Plätze einer Task, früher angelegte Matrizen zuerst (bei gleicher Zeit nach `id`). Eine erledigte hat keinen: Sie ist
 * auf der Matrix nicht zu sehen.
 */
export function matrixPlacesOf(data: MatrixData | undefined, task: Task): MatrixPlace[] {
  if (!data || task.deleted_at || task.status === 'done') return [];
  const places = new Map(
    data.cards.filter((c) => c.task === task.id).map((c) => [c.matrix, c.quadrant]),
  );
  return data.matrices
    .filter((m) => m.project === task.project)
    .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))
    .flatMap((matrix) => {
      const quadrant = places.get(matrix.id);
      return quadrant ? [{ matrix, quadrant }] : [];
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
  return cardChoices(tasks, matrix.project, present, search);
}
