import { queryOptions } from '@tanstack/react-query';

import { authenticatedRequest } from './auth';
import { progressCollection, type ProgressUpdate } from './checklist';
import { pb } from './pb';
import { createOnce, deleteForUndo } from './taskContent';

const updates = pb.collection(progressCollection);

export function progressUpdatesQuery(taskId: string) {
  return queryOptions({
    queryKey: ['progress-updates', taskId],
    queryFn: ({ signal }) =>
      authenticatedRequest(() =>
        updates.getFullList<ProgressUpdate>({
          filter: pb.filter('task = {:taskId}', { taskId }),
          sort: '-written_at,-id',
          signal,
        }),
      ),
  });
}

export function saveProgressUpdate(id: string, text: string): Promise<ProgressUpdate> {
  return authenticatedRequest(() => updates.update<ProgressUpdate>(id, { text }));
}

/**
 * Legt ein Progress update mit der ID aus der App an, wiederholbar nach einer verlorenen Antwort
 * (ADR 0002). `changed`: Der Text wurde nach einem frueheren Versuch geaendert. War dieser Versuch
 * doch angekommen, wird der neue Text nachgetragen; sonst bleibt der gespeicherte Text stehen, auch
 * wenn ihn inzwischen ein anderes Geraet bearbeitet hat.
 */
export async function addProgressUpdate(
  task: string,
  { id, text, changed }: { id: string; text: string; changed: boolean },
): Promise<ProgressUpdate> {
  const saved = await createProgressUpdate({ task, id, text });
  return changed && saved.text !== text ? saveProgressUpdate(id, text) : saved;
}

export function undoDeleteProgressUpdate(update: ProgressUpdate): Promise<ProgressUpdate> {
  const { id, task, text, written_at } = update;
  return createProgressUpdate({ id, task, text, written_at });
}

function createProgressUpdate(
  record: Pick<ProgressUpdate, 'id' | 'task' | 'text'> & { written_at?: string },
): Promise<ProgressUpdate> {
  return createOnce<ProgressUpdate>(progressCollection, record);
}

export function deleteProgressUpdate(id: string): Promise<ProgressUpdate | undefined> {
  return deleteForUndo<ProgressUpdate>('progress-updates', id);
}
