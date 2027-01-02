import type { Card, Column } from '@/lib/boards';
import type { MatrixCard } from '@/lib/matrix';
import type { Task } from '@/lib/tasks';

/**
 * What the Board and the Matrix share for showing and dragging Cards. Only the code needs a common word for a Column and a Quadrant:
 * to the user they are two different things (GLOSSARY.md, Column and Quadrant).
 */

export type ToolCard = Card | MatrixCard;

/** Where a Card can lie: a Column of a Board or a Quadrant of a Matrix, which sets nothing. */
export type CardSlot = Pick<Column, 'id' | 'name' | 'sets'>;

/** A slot with the Cards to be seen in it. */
export interface CardGroup {
  slot: CardSlot;
  cards: { card: ToolCard; task: Task }[];
}
