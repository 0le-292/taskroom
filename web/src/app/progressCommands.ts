import { progressUpdatesOf, type ProgressUpdate } from '@/lib/checklist';
import {
  deleteProgressUpdate,
  progressUpdatesQuery,
  undoDeleteProgressUpdate,
} from '@/lib/progressUpdates';

import { queryClient } from './queryClient';
import { loadCurrent, undoableRemoval } from './undoableRemoval';

async function updateList(
  taskId: string,
  change: (updates: ProgressUpdate[]) => ProgressUpdate[],
): Promise<void> {
  const { queryKey } = progressUpdatesQuery(taskId);
  await queryClient.cancelQueries({ queryKey, exact: true });
  queryClient.setQueryData<ProgressUpdate[]>(queryKey, (updates) => updates && change(updates));
  void queryClient.invalidateQueries({ queryKey, exact: true });
}

/** Setzt den vom Server bestätigten Stand in die Liste ein. */
export function putProgressUpdate(update: ProgressUpdate): Promise<void> {
  return updateList(update.task, (updates) =>
    progressUpdatesOf([...updates.filter(({ id }) => id !== update.id), update], update.task),
  );
}

export const removeProgressUpdate = undoableRemoval<ProgressUpdate>({
  toast: 'progressUpdateDeleted',
  title: (entry) => entry.text,
  remove: ({ id }) => deleteProgressUpdate(id),
  load: ({ task }) => loadCurrent(progressUpdatesQuery(task)),
  drop: ({ id, task }) => updateList(task, (updates) => updates.filter((u) => u.id !== id)),
  undo: async (deleted) => putProgressUpdate(await undoDeleteProgressUpdate(deleted)),
});
