import { progressUpdatesOf, type ProgressUpdate } from '@/lib/checklist';
import {
  deleteProgressUpdate,
  progressUpdatesQuery,
  restoreProgressUpdate,
} from '@/lib/progressUpdates';

import { queryClient } from './queryClient';
import { showToast } from './toast';

/**
 * Löschen und Undo von Progress updates. Es gibt für sie keinen Trash: Nach dem Löschen existiert der
 * Text nur noch hier, deshalb darf eine verlorene Antwort das Undo nicht kosten.
 */

/** Gelöscht abgeschickt, aber weder die Antwort noch die Liste kam an. */
const unconfirmed = new Set<string>();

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

/** Steht der Eintrag noch auf dem Server? `undefined`, wenn der Server nicht erreichbar ist. */
async function stillExists(update: ProgressUpdate): Promise<boolean | undefined> {
  const query = progressUpdatesQuery(update.task);
  // A read started before the deletion could still contain the entry.
  await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
  try {
    const updates = await queryClient.fetchQuery({ ...query, networkMode: 'always' });
    return updates.some(({ id }) => id === update.id);
  } catch {
    return undefined;
  }
}

export async function removeProgressUpdate(update: ProgressUpdate): Promise<void> {
  let deleted: ProgressUpdate | undefined;
  try {
    deleted = await deleteProgressUpdate(update.id);
    // Already gone: ours if an earlier attempt was never answered, otherwise another device's.
    if (!deleted && unconfirmed.has(update.id)) deleted = update;
  } catch {
    const exists = await stillExists(update);
    if (exists !== false) {
      if (exists === undefined) unconfirmed.add(update.id);
      showToast({ kind: 'notSaved' });
      return;
    }
    deleted = update;
  }
  unconfirmed.delete(update.id);
  await updateList(update.task, (updates) => updates.filter(({ id }) => id !== update.id));
  if (deleted) offerUndo('progressUpdateDeleted', deleted);
}

function offerUndo(kind: 'progressUpdateDeleted' | 'notSaved', deleted: ProgressUpdate): void {
  showToast({ kind, undo: () => void undoRemove(deleted) });
}

async function undoRemove(deleted: ProgressUpdate): Promise<void> {
  try {
    await putProgressUpdate(await restoreProgressUpdate(deleted));
  } catch {
    // The toast holds the only copy, so a failed Undo stays available.
    offerUndo('notSaved', deleted);
  }
}
