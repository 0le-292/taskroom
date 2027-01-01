import { ClientResponseError } from 'pocketbase';

import {
  boardDataQuery,
  type CardResult,
  restoreCard,
  deleteBoardRecord,
  moveCard,
  undoCardMove,
} from '@/lib/boardRecords';
import type { Card, Column } from '@/lib/boards';
import { worksetQuery, type Task } from '@/lib/tasks';
import { withTask } from '@/lib/workset';

import { saveNoteFirst } from './noteDraft';
import { asOwnChange } from './ownChanges';
import { showProjectProgressChange, withProjectProgressChange } from './projectProgressCommands';
import { queryClient } from './queryClient';
import { completionDate, inOrder } from './taskCommands';
import { showToast } from './toast';

export async function refreshCards(): Promise<void> {
  await Promise.all(
    [boardDataQuery.queryKey, ['tasks']].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

// Do not replay an old board snapshot over changes received during the request, and stop reads that
// started before the answer: they would briefly put the Card back. `refreshCards` reads again.
export async function saveCards(board: string, send: () => Promise<CardResult>) {
  return withProjectProgressChange(() => applyCards(board, send));
}

async function applyCards(board: string, send: () => Promise<CardResult>) {
  const before = queryClient.getQueryData(boardDataQuery.queryKey);
  const tasks = queryClient.getQueryData(worksetQuery.queryKey);
  const result = await send();
  await Promise.all(
    [boardDataQuery.queryKey, worksetQuery.queryKey].map((queryKey) =>
      queryClient.cancelQueries({ queryKey }),
    ),
  );
  if (before && before === queryClient.getQueryData(boardDataQuery.queryKey)) {
    queryClient.setQueryData(boardDataQuery.queryKey, {
      ...before,
      cards: [...before.cards.filter((c) => c.board !== board), ...result.cards],
    });
  }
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

function run(card: Card, command: () => Promise<void>): Promise<void> {
  return asOwnChange(card.task, 'other', async () => {
    try {
      await inOrder(card.task, command);
    } catch {
      showToast({ kind: 'notSaved' });
    } finally {
      await refreshCards();
    }
  });
}

/** `onAnswered`: The board shows the answer, or the move failed. */
export function move(card: Card, column: Column, before?: string, onAnswered?: () => void) {
  if (column.sets === 'done') saveNoteFirst(card.task);
  return run(card, async () => {
    const nextDate = completionDate(card.task);
    const { undo, task: result } = await saveCards(card.board, () =>
      moveCard(card.id, column.id, before),
    ).finally(onAnswered);
    if (undo)
      showToast({
        nextDate: result.next_task ? nextDate : null,
        kind: column.sets === 'done' ? 'completed' : 'waiting',
        title: result.title,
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

export function remove(card: Card) {
  // The next card in the whole board order can be in another visible column.
  const next = queryClient
    .getQueryData(boardDataQuery.queryKey)
    ?.cards.filter((c) => c.board === card.board && c.position > card.position)
    .sort((a, b) => a.position - b.position)[0];
  return run(card, async () => {
    await deleteBoardRecord('card', card.id);
    queryClient.setQueryData(
      boardDataQuery.queryKey,
      (data) => data && { ...data, cards: data.cards.filter((item) => item.id !== card.id) },
    );
    showToast({
      kind: 'cardRemoved',
      title: queryClient.getQueryData(worksetQuery.queryKey)?.find((task) => task.id === card.task)
        ?.title,
      undo: () =>
        void run(card, async () => {
          try {
            await saveCards(card.board, () => restoreCard(card, next?.id));
          } catch (error) {
            if (!(error instanceof ClientResponseError && [400, 404].includes(error.status)))
              throw error;
            showToast({ kind: 'cardRestoreUnavailable' });
          }
        }),
    });
  });
}
