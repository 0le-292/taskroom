import type { DataTag } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import {
  boardDataQuery,
  type CardResult,
  restoreCard,
  deleteBoardRecord,
  moveCard,
  undoCardMove,
} from '@/lib/boardRecords';
import type { CardTarget, ToolCard } from './useCardDrag';
import {
  createMatrixCard,
  deleteMatrix,
  matrixDataQuery,
  moveMatrixCard,
  restoreMatrix,
  type MatrixResult,
} from '@/lib/matrixRecords';
import type { Matrix } from '@/lib/matrix';
import { worksetQuery, type Task } from '@/lib/tasks';
import { withTask } from '@/lib/workset';

import { saveNoteFirst } from './noteDraft';
import { asOwnChange } from './ownChanges';
import { showProjectProgressChange, withProjectProgressChange } from './projectProgressCommands';
import { queryClient } from './queryClient';
import { completionDate, currentTask, inOrder } from './taskCommands';
import { showToast, type Toast } from './toast';

export async function refreshCards(matrix = false): Promise<void> {
  await Promise.all(
    [matrix ? matrixDataQuery.queryKey : boardDataQuery.queryKey, ['tasks']].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

// Do not replay an old board snapshot over changes received during the request, and stop reads that
// started before the answer: they would briefly put the Card back. `refreshCards` reads again.
export async function saveCards(board: string, send: () => Promise<CardResult>) {
  return withProjectProgressChange(() =>
    applyCards(send, boardDataQuery.queryKey, (before, result) => ({
      ...before,
      cards: [...before.cards.filter((c) => c.board !== board), ...result.cards],
    })),
  );
}

export function saveMatrixCards(matrix: string, send: () => Promise<MatrixResult>) {
  return withProjectProgressChange(() =>
    applyCards(send, matrixDataQuery.queryKey, (before, result) => ({
      ...before,
      cards: [...before.cards.filter((c) => c.matrix !== matrix), ...result.cards],
    })),
  );
}

async function applyCards<Data, Result extends { task: Task }>(
  send: () => Promise<Result>,
  key: DataTag<readonly unknown[], Data, Error>,
  merge: (data: Data, result: Result) => Data,
) {
  const before = queryClient.getQueryData<Data>(key);
  const tasks = queryClient.getQueryData(worksetQuery.queryKey);
  const result = await send();
  await Promise.all(
    [key, worksetQuery.queryKey].map((queryKey) => queryClient.cancelQueries({ queryKey })),
  );
  if (before && before === queryClient.getQueryData(key))
    queryClient.setQueryData<Data>(key, merge(before, result));
  const previous = tasks?.find((task) => task.id === result.task.id);
  if (previous) showProjectProgressChange(previous, result.task);
  showTask(result.task);
  return result;
}

function showTask(task: Task) {
  queryClient.setQueryData(worksetQuery.queryKey, (tasks) => {
    if (!tasks || tasks.some((item) => item.id === task.id && item.updated > task.updated))
      return tasks;
    return withTask(tasks, task);
  });
}

function run(card: ToolCard, command: () => Promise<void>): Promise<void> {
  return asOwnChange(card.task, 'other', async () => {
    try {
      await inOrder(card.task, command);
    } catch {
      showToast({ kind: 'notSaved' });
    } finally {
      await refreshCards('matrix' in card);
    }
  });
}

/** `onAnswered`: The board shows the answer, or the move failed. */
export function move(card: ToolCard, column: CardTarget, before?: string, onAnswered?: () => void) {
  if ('matrix' in card)
    return run(card, async () => {
      await saveMatrixCards(card.matrix, () => moveMatrixCard(card.id, column.id, before)).finally(
        onAnswered,
      );
    });
  if (column.sets === 'done') saveNoteFirst(card.task);
  return run(card, async () => {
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
          void run(card, () =>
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

export function remove(card: ToolCard) {
  // The next card in the whole board order can be in another visible column.
  const matrix = 'matrix' in card;
  const cards = matrix
    ? queryClient
        .getQueryData(matrixDataQuery.queryKey)
        ?.cards.filter((c) => c.matrix === card.matrix)
    : queryClient
        .getQueryData(boardDataQuery.queryKey)
        ?.cards.filter((c) => c.board === card.board);
  const next = cards
    ?.filter((c) => c.position > card.position)
    .sort((a, b) => a.position - b.position)[0];
  return run(card, async () => {
    await deleteBoardRecord(matrix ? 'matrixCard' : 'card', card.id);
    if (matrix)
      queryClient.setQueryData(
        matrixDataQuery.queryKey,
        (data) => data && { ...data, cards: data.cards.filter((item) => item.id !== card.id) },
      );
    else
      queryClient.setQueryData(
        boardDataQuery.queryKey,
        (data) => data && { ...data, cards: data.cards.filter((item) => item.id !== card.id) },
      );
    showToast({
      kind: matrix ? 'matrixCardRemoved' : 'cardRemoved',
      title: currentTask(card.task)?.title,
      undo: () =>
        void run(card, async () => {
          try {
            if (matrix)
              await saveMatrixCards(card.matrix, () =>
                createMatrixCard(card.id, card.task, card.matrix, card.quadrant, next?.id, true),
              );
            else await saveCards(card.board, () => restoreCard(card, next?.id));
          } catch (error) {
            if (!(error instanceof ClientResponseError && [400, 404].includes(error.status)))
              throw error;
            showToast({
              kind: matrix ? 'matrixCardRestoreUnavailable' : 'cardRestoreUnavailable',
            });
          }
        }),
    });
  });
}

/** Deletes the matrix, not its tasks. The server accepts the same Undo again after a lost response. */
export async function removeMatrix({ id, name }: Pick<Matrix, 'id' | 'name'>): Promise<void> {
  const { deleted_at } = await deleteMatrix(id);
  function offerUndo(kind: Toast['kind']) {
    showToast({ kind, title: name, undo: () => void undo() });
  }
  async function undo() {
    try {
      await restoreMatrix(id, deleted_at);
    } catch (error) {
      if (error instanceof ClientResponseError && [400, 404, 409].includes(error.status))
        showToast({ kind: 'matrixRestoreUnavailable' });
      else offerUndo('notSaved');
    } finally {
      await refreshCards(true);
    }
  }
  offerUndo('matrixDeleted');
}
