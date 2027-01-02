import type { DataTag, QueryKey } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import {
  boardDataQuery,
  type CardResult,
  restoreCard,
  deleteBoardRecord,
  moveCard,
  undoCardMove,
} from '@/lib/boardRecords';
import { cardsCollection, type BoardData, type Card } from '@/lib/boards';
import type { Matrix, MatrixCard, MatrixData } from '@/lib/matrix';
import {
  createMatrixCard,
  deleteMatrix,
  deleteMatrixCard,
  matrixDataQuery,
  moveMatrixCard,
  restoreMatrix,
  type MatrixResult,
} from '@/lib/matrixRecords';
import { worksetQuery, type Task } from '@/lib/tasks';
import { withTask } from '@/lib/workset';

import type { CardSlot, ToolCard } from './cardSlots';
import { saveNoteFirst } from './noteDraft';
import { asOwnChange } from './ownChanges';
import { showProjectProgressChange, withProjectProgressChange } from './projectProgressCommands';
import { queryClient } from './queryClient';
import { completionDate, currentTask, inOrder } from './taskCommands';
import { showToast, type Toast } from './toast';
import { deleteTool } from './toolCommands';

/** What differs between the Cards of a Board and those of a Matrix, apart from moving them. */
interface CardTool<C, Data, Result> {
  queryKey: DataTag<readonly unknown[], Data, Error>;
  /** The ID of the Board or Matrix. */
  toolOf: (card: C) => string;
  remove: (id: string) => Promise<void>;
  /** Puts a removed Card back before this one, otherwise at the end. */
  restore: (card: C, before?: string) => Promise<Result>;
  removed: Toast['kind'];
  restoreUnavailable: Toast['kind'];
}

const boardCards: CardTool<Card, BoardData, CardResult> = {
  queryKey: boardDataQuery.queryKey,
  toolOf: (card) => card.board,
  remove: (id) => deleteBoardRecord(cardsCollection, id),
  restore: restoreCard,
  removed: 'cardRemoved',
  restoreUnavailable: 'cardRestoreUnavailable',
};

const matrixCards: CardTool<MatrixCard, MatrixData, MatrixResult> = {
  queryKey: matrixDataQuery.queryKey,
  toolOf: (card) => card.matrix,
  remove: deleteMatrixCard,
  restore: ({ id, task, matrix, quadrant }, before) =>
    createMatrixCard(id, task, matrix, quadrant, before, true),
  removed: 'matrixCardRemoved',
  restoreUnavailable: 'matrixCardRestoreUnavailable',
};

async function refresh(tool: { queryKey: QueryKey }): Promise<void> {
  await Promise.all(
    [tool.queryKey, ['tasks']].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

export function refreshCards(): Promise<void> {
  return refresh(boardCards);
}

export function refreshMatrixCards(): Promise<void> {
  return refresh(matrixCards);
}

export function saveCards(board: string, send: () => Promise<CardResult>): Promise<CardResult> {
  return save(boardCards, board, send);
}

export function saveMatrixCards(
  matrix: string,
  send: () => Promise<MatrixResult>,
): Promise<MatrixResult> {
  return save(matrixCards, matrix, send);
}

// Do not replay an old snapshot over changes received during the request, and stop reads that
// started before the answer: they would briefly put the Card back. `refresh` reads again.
function save<
  C,
  Data extends { cards: readonly C[] },
  Result extends { cards: readonly C[]; task: Task },
>(
  { queryKey: key, toolOf }: CardTool<C, Data, Result>,
  id: string,
  send: () => Promise<Result>,
): Promise<Result> {
  return withProjectProgressChange(async () => {
    const before = queryClient.getQueryData<Data>(key);
    const tasks = queryClient.getQueryData(worksetQuery.queryKey);
    const result = await send();
    await Promise.all(
      [key, worksetQuery.queryKey].map((queryKey) => queryClient.cancelQueries({ queryKey })),
    );
    if (before && before === queryClient.getQueryData(key))
      queryClient.setQueryData<Data>(key, {
        ...before,
        cards: [...before.cards.filter((card) => toolOf(card) !== id), ...result.cards],
      });
    const previous = tasks?.find((task) => task.id === result.task.id);
    if (previous) showProjectProgressChange(previous, result.task);
    showTask(result.task);
    return result;
  });
}

export function showTask(task: Task) {
  queryClient.setQueryData(worksetQuery.queryKey, (tasks) => {
    if (!tasks || tasks.some((item) => item.id === task.id && item.updated > task.updated))
      return tasks;
    return withTask(tasks, task);
  });
}

function run(
  tool: { queryKey: QueryKey },
  { task }: ToolCard,
  command: () => Promise<void>,
): Promise<void> {
  return asOwnChange(task, 'other', async () => {
    try {
      await inOrder(task, command);
    } catch {
      showToast({ kind: 'notSaved' });
    } finally {
      await refresh(tool);
    }
  });
}

/** `onAnswered`: The view shows the answer, or the move failed. */
export function move(
  card: ToolCard,
  slot: CardSlot,
  before?: string,
  onAnswered?: () => void,
): Promise<void> {
  return 'matrix' in card
    ? run(matrixCards, card, async () => {
        await saveMatrixCards(card.matrix, () => moveMatrixCard(card.id, slot.id, before)).finally(
          onAnswered,
        );
      })
    : moveOnBoard(card, slot, before, onAnswered);
}

/** The Column can complete the Task or set it to Waiting. */
function moveOnBoard(
  card: Card,
  column: CardSlot,
  before?: string,
  onAnswered?: () => void,
): Promise<void> {
  if (column.sets === 'done') saveNoteFirst(card.task);
  return run(boardCards, card, async () => {
    const nextDate = completionDate(card.task);
    const { undo, task: result } = await saveCards(card.board, () =>
      moveCard(card.id, column.id, before),
    ).finally(onAnswered);
    if (undo)
      showToast({
        title: result.title,
        nextDate: result.next_task ? nextDate : null,
        kind: column.sets === 'done' ? 'completed' : 'waiting',
        undo: () =>
          void run(boardCards, card, () =>
            withProjectProgressChange(async () => {
              const previous = queryClient
                .getQueryData(worksetQuery.queryKey)
                ?.find((task) => task.id === card.task);
              const { applied, task } = await undoCardMove(card.id, undo);
              if (previous) showProjectProgressChange(previous, task);
              showTask(task);
              if (!applied) showToast({ kind: 'undoUnavailable' });
            }),
          ),
      });
  });
}

export function remove(card: ToolCard): Promise<void> {
  return 'matrix' in card ? removeFrom(matrixCards, card) : removeFrom(boardCards, card);
}

function removeFrom<
  C extends ToolCard,
  Data extends { cards: readonly C[] },
  Result extends { cards: readonly C[]; task: Task },
>(tool: CardTool<C, Data, Result>, card: C): Promise<void> {
  const { queryKey, toolOf } = tool;
  // The next card in the whole order can be in another visible slot.
  const next = queryClient
    .getQueryData<Data>(queryKey)
    ?.cards.filter((c) => toolOf(c) === toolOf(card) && c.position > card.position)
    .sort((a, b) => a.position - b.position)[0];
  return run(tool, card, async () => {
    await tool.remove(card.id);
    queryClient.setQueryData<Data>(
      queryKey,
      (data) => data && { ...data, cards: data.cards.filter((item) => item.id !== card.id) },
    );
    showToast({
      kind: tool.removed,
      title: currentTask(card.task)?.title,
      undo: () =>
        void run(tool, card, async () => {
          try {
            await save(tool, toolOf(card), () => tool.restore(card, next?.id));
          } catch (error) {
            if (!(error instanceof ClientResponseError && [400, 404].includes(error.status)))
              throw error;
            showToast({ kind: tool.restoreUnavailable });
          }
        }),
    });
  });
}

export function removeMatrix(matrix: Pick<Matrix, 'id' | 'name'>): Promise<void> {
  return deleteTool(matrix, {
    remove: deleteMatrix,
    restore: restoreMatrix,
    refresh: refreshMatrixCards,
    deleted: 'matrixDeleted',
    unavailable: 'matrixRestoreUnavailable',
  });
}
