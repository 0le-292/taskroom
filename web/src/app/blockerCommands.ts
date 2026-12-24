import { blockedByQuery, createBlockedBy, deleteBlockedBy } from '@/lib/blockedBy';
import { removedByMove, type BlockedBy } from '@/lib/blockers';
import { pbBackend, worksetQueryKey } from '@/lib/tasks';
import { withTimeLimit } from '@/lib/timeLimit';

import { queryClient } from './queryClient';
import { loadCurrent } from './undoableRemoval';

/**
 * Lädt Verbindungen und Tasks neu: Eine Verbindung weniger kann eine Task in die Inbox zurückbringen.
 * Darauf wird nie gewartet, sonst bliebe die Oberfläche ohne Netz gesperrt.
 */
export function refreshBlockers(): void {
  void queryClient.invalidateQueries({ queryKey: blockedByQuery.queryKey });
  void queryClient.invalidateQueries({ queryKey: worksetQueryKey });
}

async function show(update: (pairs: BlockedBy[]) => BlockedBy[]): Promise<void> {
  // A read started before the change could bring back the old pairs.
  await queryClient.cancelQueries({ queryKey: blockedByQuery.queryKey });
  queryClient.setQueryData(blockedByQuery.queryKey, (pairs) => pairs && update(pairs));
  refreshBlockers();
}

export async function addBlocker(id: string, task: string, blocker: string): Promise<void> {
  const saved = await createBlockedBy(id, task, blocker);
  await show((pairs) => [...pairs.filter((pair) => pair.id !== id), saved]);
}

export async function removeBlocker(id: string): Promise<void> {
  await deleteBlockedBy(id);
  await show((pairs) => pairs.filter((pair) => pair.id !== id));
}

/**
 * Wie viele Verbindungen ein Move in dieses Project (`''`: in keines) entfernt. Zählt nach dem Stand auf
 * dem Server, denn ein anderes Gerät kann Project und Verbindungen inzwischen geändert haben.
 */
export function countRemovedByMove(taskId: string, projectId: string): Promise<number> {
  return withTimeLimit(async (signal) => {
    const [task, pairs] = await Promise.all([
      pbBackend.getOne(taskId, signal),
      loadCurrent(blockedByQuery),
    ]);
    return removedByMove(task, pairs, projectId);
  });
}
