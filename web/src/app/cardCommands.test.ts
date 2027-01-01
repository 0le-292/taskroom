import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Card, Column } from '@/lib/boards';
import type { Task } from '@/lib/tasks';

import type { Toast } from './toast';

/**
 * Karten verschieben ändert die Task. Deshalb wartet es wie jede andere Änderung auf die vorige an
 * derselben Task: Sonst könnte ein spät verarbeitetes „Complete“ das letzte Verschieben überholen.
 */

const answers: (() => void)[] = [];
const moveCard = vi.fn<(id: string, column: string, before?: string) => Promise<unknown>>();
const saved = { id: 't1', updated: '2026-12-29 10:00:00.000Z', status: 'done' } as Task;

vi.mock(import('@/lib/tasks'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    currentUserId: () => 'u1',
    pbBackend: {
      ...original.pbBackend,
      update: () => new Promise<Task>((resolve) => answers.push(() => resolve(saved))),
    },
  };
});
vi.mock(import('@/lib/boardRecords'), async (importOriginal) => ({
  ...(await importOriginal()),
  moveCard: moveCard as never,
  deleteBoardRecord: () => Promise.resolve(),
}));
const showToast = vi.fn<(toast: Omit<Toast, 'key'>) => number>();
vi.mock(import('./toast'), async (importOriginal) => ({ ...(await importOriginal()), showToast }));

const { move, remove } = await import('./cardCommands');
const { queryClient } = await import('./queryClient');
const { runAction } = await import('./taskCommands');

const card = { id: 'k1', board: 'b1', task: 't1', column: 'c1', position: 1 } as Card;
const review = { id: 'c2', board: 'b1', name: 'Review', sets: '' } as Column;

beforeEach(() => {
  answers.length = 0;
  moveCard.mockReset().mockResolvedValue({ cards: [], task: saved, undo: null });
  showToast.mockReset().mockReturnValue(1);
  queryClient.clear();
});

it('wartet mit dem Verschieben auf die vorige Änderung derselben Task', async () => {
  const complete = runAction('t1', 'complete');
  const moved = move(card, review);
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  expect(moveCard).not.toHaveBeenCalled();

  answers[0]?.();
  await Promise.all([complete, moved]);
  expect(moveCard).toHaveBeenCalledExactlyOnceWith('k1', 'c2', undefined);
});

it('zeigt keinen älteren Stand, der beim Verschieben noch unterwegs war', async () => {
  const { boardDataQuery } = await import('@/lib/boardRecords');
  const { worksetQuery } = await import('@/lib/tasks');
  const old = { ...saved, status: 'open', updated: '2026-12-29 09:00:00.000Z' } as Task;
  queryClient.setQueryData(worksetQuery.queryKey, [old]);
  queryClient.setQueryData(boardDataQuery.queryKey, { boards: [], columns: [], cards: [card] });
  let arrive: ((tasks: Task[]) => void) | undefined;
  const late = queryClient
    .fetchQuery({
      queryKey: worksetQuery.queryKey,
      queryFn: () => new Promise<Task[]>((resolve) => (arrive = resolve)),
      staleTime: 0,
    })
    .catch(() => undefined);

  const moved = move(card, review);
  await moved;
  arrive?.([old]);
  await late;
  expect(queryClient.getQueryData(worksetQuery.queryKey)?.[0]?.status).toBe('done');
});

it('meldet Antwort und Fehler, damit die abgelegte Karte nicht hängen bleibt', async () => {
  const answered = vi.fn();
  await move(card, review, undefined, answered);
  expect(answered).toHaveBeenCalledTimes(1);

  moveCard.mockRejectedValueOnce(new Error('offline'));
  await move(card, review, undefined, answered);
  expect(answered).toHaveBeenCalledTimes(2);
});

describe('Titel in der Meldung (#138)', () => {
  const titled = { ...saved, title: 'Estrich bestellen' };

  it.each([
    ['done', 'completed'],
    ['waiting', 'waiting'],
  ] as const)('steht beim Verschieben dabei: Spalte setzt %s', async (sets, kind) => {
    moveCard.mockResolvedValue({ cards: [], task: titled, undo: {} });
    await move(card, { ...review, sets });
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind, title: 'Estrich bestellen' }),
    );
  });

  it('steht beim Wegnehmen vom Board dabei', async () => {
    const { worksetQuery } = await import('@/lib/tasks');
    queryClient.setQueryData(worksetQuery.queryKey, [titled]);
    await remove(card);
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'cardRemoved', title: 'Estrich bestellen' }),
    );
  });
});
