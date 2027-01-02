import { ClientResponseError } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Matrix, MatrixCard } from '@/lib/matrix';

import type { Toast } from './toast';

/**
 * Undo nach Delete matrix und Remove from matrix. Der Server nimmt dasselbe Undo mehrmals an, deshalb darf ein
 * Aussetzer im Netz es nicht kosten. Hat sich inzwischen etwas geändert, sagt die Meldung, was.
 */

type Shown = Omit<Toast, 'key'>;
const showToast = vi.fn<(toast: Shown) => number>();
const deleteMatrix = vi.fn<(id: string) => Promise<{ deleted_at: string }>>();
const restoreMatrix = vi.fn<(id: string, deletedAt: string) => Promise<unknown>>();
const createMatrixCard = vi.fn<(...args: unknown[]) => Promise<unknown>>();

vi.mock(import('./toast'), async (importOriginal) => ({ ...(await importOriginal()), showToast }));
vi.mock(import('@/lib/matrixRecords'), async (importOriginal) => ({
  ...(await importOriginal()),
  deleteMatrix,
  restoreMatrix: restoreMatrix as never,
  createMatrixCard: createMatrixCard as never,
}));
vi.mock(import('@/lib/boardRecords'), async (importOriginal) => ({
  ...(await importOriginal()),
  deleteBoardRecord: () => Promise.resolve(),
}));

const { remove, removeMatrix } = await import('./cardCommands');

const matrix = { id: 'm1', project: 'p1', name: 'Prioritäten' } as Matrix;
const deletedAt = '2027-01-01 10:00:00.000Z';
const refused = (status: number) => new ClientResponseError({ status });
const last = () => showToast.mock.lastCall?.[0];

beforeEach(() => {
  showToast.mockReset().mockReturnValue(1);
  deleteMatrix.mockReset().mockResolvedValue({ deleted_at: deletedAt });
  restoreMatrix.mockReset().mockResolvedValue({});
  createMatrixCard.mockReset();
});

describe('Undo nach Delete matrix', () => {
  it('bietet nach einem Aussetzer dasselbe Undo noch einmal an', async () => {
    await removeMatrix(matrix);
    expect(last()).toMatchObject({ kind: 'matrixDeleted', title: 'Prioritäten' });

    restoreMatrix.mockRejectedValueOnce(refused(0));
    last()?.undo?.();
    await vi.waitFor(() => expect(last()?.kind).toBe('notSaved'));
    expect(last()?.title).toBe('Prioritäten');

    last()?.undo?.();
    await vi.waitFor(() => expect(restoreMatrix).toHaveBeenCalledTimes(2));
    expect(restoreMatrix.mock.calls).toEqual([
      ['m1', deletedAt],
      ['m1', deletedAt],
    ]);
    expect(showToast).toHaveBeenCalledTimes(2);
  });

  it.each([400, 404, 409])('sagt bei %i, dass es nicht mehr geht', async (status) => {
    await removeMatrix(matrix);
    restoreMatrix.mockRejectedValueOnce(refused(status));
    last()?.undo?.();
    await vi.waitFor(() => expect(last()?.kind).toBe('matrixRestoreUnavailable'));
    expect(last()?.undo).toBeUndefined();
  });
});

it('nennt nach Remove from matrix die Matrix, wenn die Task nicht zurück kann', async () => {
  const card = { id: 'k1', matrix: 'm1', task: 't1', quadrant: 'plan', position: 1 } as MatrixCard;
  await remove(card);
  createMatrixCard.mockRejectedValueOnce(refused(400));
  last()?.undo?.();
  await vi.waitFor(() => expect(last()?.kind).toBe('matrixCardRestoreUnavailable'));
});
