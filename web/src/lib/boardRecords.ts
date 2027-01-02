import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import {
  boardsCollection,
  cardsCollection,
  columnsCollection,
  type Board,
  type BoardData,
  type Card,
  type Column,
} from './boards';
import { matrixCardsCollection } from './matrix';
import { pb } from './pb';
import { currentUserId, type Task } from './tasks';
import { withTimeLimit } from './timeLimit';

const boards = pb.collection(boardsCollection);
const columns = pb.collection(columnsCollection);
const cards = pb.collection(cardsCollection);

export const boardDataQuery = queryOptions({
  queryKey: ['boards'],
  queryFn: ({ signal }) => loadBoardData(signal),
});

export function loadBoardData(signal: AbortSignal): Promise<BoardData> {
  return authenticatedRequest(async () => {
    const [boardRecords, columnRecords, cardRecords] = await Promise.all([
      boards.getFullList<Board>({ sort: 'created,id', signal }),
      columns.getFullList<Column>({ signal }),
      cards.getFullList<Card>({ signal }),
    ]);
    return { boards: boardRecords, columns: columnRecords, cards: cardRecords };
  });
}

export function createBoard(
  id: string,
  project: string,
  name: string,
  names: readonly string[],
): Promise<{ board: Board; columns: Column[] }> {
  return withTimeLimit((signal) =>
    authenticatedRequest(() =>
      pb.send('/api/taskroom/boards', {
        method: 'POST',
        body: { id, project, name, columns: names },
        signal,
      }),
    ),
  );
}

export function createColumn(id: string, board: string, name: string): Promise<Column> {
  return withTimeLimit((signal) =>
    authenticatedRequest(async () => {
      try {
        return await columns.create<Column>(
          { id, board, name, owner: currentUserId() },
          { signal },
        );
      } catch (error) {
        // A lost reply can leave the column on the server. Keep the same ID on retry.
        const saved = await columns.getOne<Column>(id, { signal }).catch(() => undefined);
        if (saved?.board !== board) throw error;
        return saved;
      }
    }),
  );
}

export function renameBoard(id: string, name: string): Promise<Board> {
  return withTimeLimit((signal) =>
    authenticatedRequest(() => boards.update<Board>(id, { name }, { signal })),
  );
}

export function updateColumn(
  id: string,
  patch: Partial<Pick<Column, 'name' | 'sets'>>,
): Promise<Column> {
  return withTimeLimit((signal) =>
    authenticatedRequest(() => columns.update<Column>(id, patch, { signal })),
  );
}

export function moveColumn(id: string, before: string): Promise<{ columns: Column[] }> {
  return withTimeLimit((signal) =>
    authenticatedRequest(() =>
      pb.send(`/api/taskroom/columns/${id}/move`, { method: 'POST', body: { before }, signal }),
    ),
  );
}

export function deleteBoardRecord(
  kind: 'board' | 'column' | 'card' | 'matrixCard',
  id: string,
): Promise<void> {
  return withTimeLimit((signal) =>
    authenticatedRequest(async () => {
      try {
        const collection = {
          board: boards,
          column: columns,
          card: cards,
          matrixCard: pb.collection(matrixCardsCollection),
        }[kind];
        await collection.delete(id, { signal });
      } catch (error) {
        if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
      }
    }),
  );
}

function postCard<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return withTimeLimit((signal) =>
    authenticatedRequest(() =>
      pb.send('/api/taskroom/cards' + path, { method: 'POST', body, signal }),
    ),
  );
}

export function createCard(id: string, task: string, column: string) {
  return postCard<CardResult>('', { id, task, column, before: '' });
}

export function restoreCard({ id, task, column }: Card, before = '') {
  return postCard<CardResult>('', { id, task, column, before, restoreOnly: true });
}

export interface CardResult {
  cards: Card[];
  task: Task;
  undo: unknown;
}

export function moveCard(id: string, column: string, before?: string) {
  return postCard<CardResult>(`/${id}/move`, { column, before });
}

export function undoCardMove(id: string, undo: unknown) {
  return postCard<{ applied: boolean; task: Task }>(`/${id}/undo-move`, { undo });
}
