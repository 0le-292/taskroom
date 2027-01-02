import { queryOptions } from '@tanstack/react-query';
import { authenticatedRequest } from './auth';
import { deleteBoardRecord } from './boardRecords';
import {
  matricesCollection,
  matrixCardsCollection,
  type Matrix,
  type MatrixCard,
  type MatrixData,
} from './matrix';
import { pb } from './pb';
import type { Task } from './tasks';
import { withTimeLimit } from './timeLimit';
import { postTool } from './toolCalls';

const matrices = pb.collection(matricesCollection);
const cards = pb.collection(matrixCardsCollection);

export function loadMatrixData(signal: AbortSignal): Promise<MatrixData> {
  return authenticatedRequest(async () => {
    const [tools, entries] = await Promise.all([
      matrices.getFullList<Matrix>({ signal }),
      cards.getFullList<MatrixCard>({ signal }),
    ]);
    return { matrices: tools, cards: entries };
  });
}
export const matrixDataQuery = queryOptions({
  queryKey: ['matrices'],
  queryFn: ({ signal }) => loadMatrixData(signal),
});

export function createMatrix(id: string, project: string, name: string) {
  return postTool<{ matrix: Matrix }>('matrices', { id, project, name });
}
export function renameMatrix(id: string, name: string) {
  return withTimeLimit((signal) =>
    authenticatedRequest(() => matrices.update<Matrix>(id, { name }, { signal })),
  );
}
export function deleteMatrix(id: string) {
  return postTool<{ deleted_at: string }>(`matrices/${id}/delete`, {});
}
export function restoreMatrix(id: string, deleted_at: string) {
  return postTool<{ matrix: Matrix; cards: MatrixCard[] }>(`matrices/${id}/undo-delete`, {
    deleted_at,
  });
}
export interface MatrixResult {
  task: Task;
  cards: MatrixCard[];
}
export function createMatrixCard(
  id: string,
  task: string,
  matrix: string,
  quadrant: string,
  before = '',
  restoreOnly = false,
) {
  return postTool<MatrixResult>('matrix-cards', {
    id,
    task,
    matrix,
    quadrant,
    before,
    restoreOnly,
  });
}
export function deleteMatrixCard(id: string) {
  return deleteBoardRecord(matrixCardsCollection, id);
}
export function moveMatrixCard(id: string, quadrant: string, before?: string) {
  return postTool<MatrixResult>(`matrix-cards/${id}/move`, { quadrant, before });
}
