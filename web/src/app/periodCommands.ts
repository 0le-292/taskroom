import { blockedByQuery } from '@/lib/blockedBy';
import { isBlocked } from '@/lib/blockers';
import { worksetQuery, type Task } from '@/lib/tasks';
import type { PeriodDays, Timeline } from '@/lib/timeline';
import {
  changePeriod,
  createPlannedTask,
  deleteTimeline,
  restoreTimeline,
  timelineDataQuery,
  undoPeriodChange,
  type PeriodResult,
} from '@/lib/timelineRecords';

import { showTask } from './cardCommands';
import { asOwnChange } from './ownChanges';
import { withProjectProgressChange } from './projectProgressCommands';
import { queryClient } from './queryClient';
import { inOrder, renameTask, runAction } from './taskCommands';
import { showToast, type Toast } from './toast';
import { deleteTool } from './toolCommands';

/**
 * Changes to a Period (Spec M10, stories 8 to 10 and 15 to 17). What a new start means for a Snoozed task is
 * decided by the server alone; the message follows its answer.
 */

const { queryKey } = timelineDataQuery;

/** Shows the answer before the lists are read again, so nothing jumps back in between. */
async function show<T extends PeriodResult>(send: () => Promise<T>): Promise<T> {
  const result = await send();
  // A read started before the change would bring back the old days.
  await Promise.all(
    [queryKey, worksetQuery.queryKey].map((key) => queryClient.cancelQueries({ queryKey: key })),
  );
  queryClient.setQueryData(
    queryKey,
    (data) =>
      data && {
        ...data,
        periods: [
          ...data.periods.filter((period) => period.task !== result.task.id),
          ...(result.period ? [result.period] : []),
        ],
      },
  );
  showTask(result.task);
  return result;
}

function refresh(): void {
  void queryClient.invalidateQueries({ queryKey });
  void queryClient.invalidateQueries({ queryKey: ['tasks'] });
}

async function run<T>(id: string, command: () => Promise<T>): Promise<T> {
  return asOwnChange(id, 'other', async () => {
    try {
      return await inOrder(id, command);
    } finally {
      refresh();
    }
  });
}

function messageFor(before: Task, { task, period }: PeriodResult): Omit<Toast, 'key'> {
  if (!period) return { kind: 'planRemoved' };
  const { starts_on, ends_on } = period;
  if (before.availability === 'snoozed' && task.status === 'open') {
    const tasks = queryClient.getQueryData(worksetQuery.queryKey) ?? [];
    const pairs = queryClient.getQueryData(blockedByQuery.queryKey);
    if (task.availability === 'available' && !isBlocked(task, tasks, pairs)) {
      return { kind: 'planReturned' };
    }
    if (task.availability === 'snoozed' && task.snooze_date !== before.snooze_date) {
      return {
        kind: 'planReturns',
        days: { starts_on: task.snooze_date, ends_on: task.snooze_date },
      };
    }
  }
  return { kind: 'planMoved', days: { starts_on, ends_on } };
}

/** Sets, moves or removes (two empty days) the Period of a task. Resolves to whether it was saved. */
export async function planTask(
  task: Task,
  timeline: Pick<Timeline, 'id'>,
  days: PeriodDays,
): Promise<boolean> {
  try {
    await run(task.id, async () => {
      const before = daysOf(task.id);
      const result = await show(() => changePeriod(task.id, timeline.id, days));
      const { undo } = result;
      if (undo)
        offerUndo({ ...messageFor(task, result), title: result.task.title }, task.id, undo, before);
    });
    return true;
  } catch {
    showToast({ kind: 'notSaved', title: task.title });
    return false;
  }
}

function daysOf(task: string): string {
  const period = queryClient.getQueryData(queryKey)?.periods.find((item) => item.task === task);
  return period ? period.starts_on + period.ends_on : '';
}

/** `before`: the days the undo brings back. */
function offerUndo(toast: Omit<Toast, 'key'>, id: string, undo: unknown, before: string): void {
  showToast({
    ...toast,
    undo: () =>
      void run(id, async () => {
        const { applied } = await show(() => undoPeriodChange(id, undo));
        // After a lost answer the undo may already have happened.
        if (!applied && daysOf(id) !== before) showToast({ kind: 'periodUndoUnavailable' });
      }).catch(() => offerUndo({ kind: 'notSaved', title: toast.title }, id, undo, before)),
  });
}

/**
 * Creates a task in the timeline. Rejects if it was not saved. A retry has the same ID and may find the task already
 * there, then with the title and days sent first. `corrected`: The user has changed them since.
 */
export async function addPlannedTask(
  timeline: Pick<Timeline, 'id'>,
  { id, title, corrected }: { id: string; title: string; corrected: boolean },
  days: PeriodDays,
): Promise<void> {
  const { task } = await run(id, () =>
    withProjectProgressChange(async () => {
      const created = await show(() => createPlannedTask(timeline.id, id, title, days));
      const { period } = created;
      return corrected && (period?.starts_on !== days.starts_on || period.ends_on !== days.ends_on)
        ? show(() => changePeriod(id, timeline.id, days))
        : created;
    }),
  );
  if (corrected && task.title !== title && !(await renameTask(id, title))) {
    throw new Error('Title not saved');
  }
  const snoozed = task.availability === 'snoozed';
  showToast({
    kind: snoozed ? 'plannedSnoozed' : 'plannedInInbox',
    ...(snoozed ? { days: { starts_on: task.snooze_date, ends_on: task.snooze_date } } : {}),
    title,
    // Into the Trash, so nothing written in the meantime is lost (Spec M10).
    undo: () => void runAction(id, 'delete'),
  });
}

export function removeTimeline(timeline: Pick<Timeline, 'id' | 'name'>): Promise<void> {
  return deleteTool(timeline, {
    remove: deleteTimeline,
    restore: restoreTimeline,
    refresh: () => queryClient.invalidateQueries({ queryKey }),
    deleted: 'timelineDeleted',
    unavailable: 'timelineRestoreUnavailable',
  });
}
