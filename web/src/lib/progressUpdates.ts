import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { currentUserId } from './tasks';

export interface ProgressUpdate {
  id: string;
  task: string;
  text: string;
  written_at: string;
}

export const PROGRESS_UPDATE_MAX_LENGTH = 2_000;

const updates = pb.collection('progress_updates');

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

export function addProgressUpdate(task: string, id: string, text: string): Promise<ProgressUpdate> {
  return createProgressUpdate({ task, id, text }, true);
}

export function restoreProgressUpdate(update: ProgressUpdate): Promise<ProgressUpdate> {
  return createProgressUpdate(update, false);
}

function createProgressUpdate(
  record: Omit<ProgressUpdate, 'written_at'> & { written_at?: string },
  allowTextChange: boolean,
): Promise<ProgressUpdate> {
  return authenticatedRequest(async () => {
    try {
      return await updates.create<ProgressUpdate>({ ...record, owner: currentUserId() });
    } catch (error) {
      // A retry after a lost response must reuse the ID and keep the original creation date.
      const saved = await updates.getOne<ProgressUpdate>(record.id).catch(() => undefined);
      if (saved?.task !== record.task) throw error;
      return allowTextChange && saved.text !== record.text
        ? updates.update<ProgressUpdate>(record.id, { text: record.text })
        : saved;
    }
  });
}

export function deleteProgressUpdate(id: string): Promise<void> {
  return authenticatedRequest(async () => {
    try {
      await updates.delete(id);
    } catch (error) {
      if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
    }
  });
}
