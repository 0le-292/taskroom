import { blockedByQuery, createBlockedBy, deleteBlockedBy } from '@/lib/blockedBy';
import { removedByMove, type BlockedBy } from '@/lib/blockers';
import { loadBoardData } from '@/lib/boardRecords';
import { toolsLeftByMove, type ProjectTool } from '@/lib/projectTools';
import { loadMatrixData } from '@/lib/matrixRecords';
import { pbBackend, worksetQueryKey } from '@/lib/tasks';
import { loadTimelineData } from '@/lib/timelineRecords';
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
 * Welche Werkzeuge und wie viele Verbindungen ein Move in dieses Project (`''`: in keines) entfernt. Zählt nach dem Stand auf
 * dem Server, denn ein anderes Gerät kann Project und Verbindungen inzwischen geändert haben.
 */
export interface MoveLoss {
  blockedByCount: number;
  tools: ProjectTool[];
}

export function removedOnMove(taskId: string, projectId: string): Promise<MoveLoss> {
  return withTimeLimit(async (signal) => {
    const [task, pairs] = await Promise.all([
      pbBackend.getOne(taskId, signal),
      loadCurrent(blockedByQuery),
    ]);
    const [boards, matrices, timelines] =
      task.project && task.project !== projectId
        ? await Promise.all([
            loadBoardData(signal),
            loadMatrixData(signal),
            loadTimelineData(signal),
          ])
        : [];
    return {
      blockedByCount: removedByMove(task, pairs, projectId),
      tools: toolsLeftByMove({ boards, matrices, timelines }, task, projectId),
    };
  });
}
