import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProgressUpdate } from '@/lib/checklist';
import type * as ProgressUpdates from '@/lib/progressUpdates';

const api = vi.hoisted(() => ({
  list: vi.fn<() => Promise<ProgressUpdate[]>>(),
  remove: vi.fn<(id: string) => Promise<ProgressUpdate | undefined>>(),
  undoDelete: vi.fn<(update: ProgressUpdate) => Promise<ProgressUpdate>>(),
}));
const showToast = vi.hoisted(() =>
  vi.fn<(toast: { kind: string; title?: string; undo?: () => void }) => void>(),
);

vi.mock('./toast', () => ({ showToast }));
vi.mock(import('@/lib/progressUpdates'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    progressUpdatesQuery: ((taskId: string) => ({
      ...original.progressUpdatesQuery(taskId),
      queryFn: api.list,
      retry: false,
    })) as unknown as typeof ProgressUpdates.progressUpdatesQuery,
    deleteProgressUpdate: api.remove,
    undoDeleteProgressUpdate: api.undoDelete,
  };
});

const { queryClient } = await import('./queryClient');
const { removeProgressUpdate } = await import('./progressCommands');

const entry: ProgressUpdate = {
  id: 'p1',
  owner: 'u1',
  task: 't1',
  text: 'Boxes ordered',
  written_at: '2026-12-20 10:00:00.000Z',
  created: '2026-12-20 10:00:00.000Z',
  updated: '2026-12-20 10:00:00.000Z',
};
const key = ['progress-updates', 't1'];
const lost = () => Promise.reject(new Error('Antwort verloren'));
const shown = () => queryClient.getQueryData<ProgressUpdate[]>(key);
const toast = () => showToast.mock.lastCall?.[0];

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  queryClient.setQueryData(key, [entry]);
});

describe('Löschen mit verlorener Antwort', () => {
  it('bietet Undo an, wenn der Eintrag auf dem Server weg ist', async () => {
    api.remove.mockImplementation(lost);
    api.list.mockResolvedValue([]);
    await removeProgressUpdate(entry);
    expect(toast()).toMatchObject({ kind: 'progressUpdateDeleted' });
    expect(toast()?.undo).toBeTypeOf('function');
    expect(shown()).toEqual([]);
  });

  it('meldet „Not saved“ ohne Undo, wenn der Eintrag noch da ist', async () => {
    api.remove.mockImplementation(lost);
    api.list.mockResolvedValue([entry]);
    await removeProgressUpdate(entry);
    expect(toast()).toEqual({ kind: 'notSaved' });
    expect(shown()).toEqual([entry]);

    // Danach löscht ihn ein anderes Gerät: kein Undo für eine fremde Löschung.
    showToast.mockClear();
    api.remove.mockResolvedValue(undefined);
    api.list.mockResolvedValue([]);
    await removeProgressUpdate(entry);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('bietet Undo beim zweiten Versuch an, wenn auch die Liste nicht ankam', async () => {
    api.remove.mockImplementation(lost);
    api.list.mockImplementation(lost);
    await removeProgressUpdate(entry);
    expect(toast()).toEqual({ kind: 'notSaved' });
    expect(shown()).toEqual([entry]);

    api.remove.mockResolvedValue(undefined);
    api.list.mockResolvedValue([]);
    await removeProgressUpdate(entry);
    expect(toast()?.kind).toBe('progressUpdateDeleted');
    expect(toast()?.undo).toBeTypeOf('function');
  });
});

it('bietet ein gescheitertes Undo erneut an', async () => {
  api.remove.mockResolvedValue(entry);
  api.list.mockResolvedValue([]);
  await removeProgressUpdate(entry);

  api.undoDelete.mockImplementation(lost);
  toast()?.undo?.();
  await vi.waitFor(() => expect(toast()?.kind).toBe('notSaved'));

  api.undoDelete.mockResolvedValue(entry);
  api.list.mockResolvedValue([entry]);
  toast()?.undo?.();
  await vi.waitFor(() => expect(shown()).toEqual([entry]));
  expect(api.undoDelete).toHaveBeenLastCalledWith(entry);
});

it('nennt in der Meldung den gelöschten Text, auch wenn Undo scheitert (#138)', async () => {
  api.remove.mockResolvedValue(entry);
  await removeProgressUpdate(entry);
  expect(toast()).toMatchObject({ kind: 'progressUpdateDeleted', title: 'Boxes ordered' });

  api.undoDelete.mockImplementation(lost);
  toast()?.undo?.();
  await vi.waitFor(() => expect(toast()?.kind).toBe('notSaved'));
  expect(toast()).toMatchObject({ title: 'Boxes ordered' });
});
