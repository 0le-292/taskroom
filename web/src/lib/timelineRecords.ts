import { queryOptions } from '@tanstack/react-query';

import { authenticatedRequest } from './auth';
import { pb } from './pb';
import type { Task } from './tasks';
import { withTimeLimit } from './timeLimit';
import {
  periodsCollection,
  timelinesCollection,
  type Period,
  type PeriodDays,
  type Timeline,
  type TimelineData,
} from './timeline';
import { postTool } from './toolCalls';

const timelines = pb.collection(timelinesCollection);
const periods = pb.collection(periodsCollection);

export function loadTimelineData(signal: AbortSignal): Promise<TimelineData> {
  return authenticatedRequest(async () => {
    const [tools, entries] = await Promise.all([
      timelines.getFullList<Timeline>({ signal }),
      periods.getFullList<Period>({ signal }),
    ]);
    return { timelines: tools, periods: entries };
  });
}

export const timelineDataQuery = queryOptions({
  queryKey: ['timelines'],
  queryFn: ({ signal }) => loadTimelineData(signal),
});

export function createTimeline(id: string, project: string, name: string) {
  return postTool<{ timeline: Timeline }>('timelines', { id, project, name });
}
export function renameTimeline(id: string, name: string) {
  return withTimeLimit((signal) =>
    authenticatedRequest(() => timelines.update<Timeline>(id, { name }, { signal })),
  );
}
export function deleteTimeline(id: string) {
  return postTool<{ deleted_at: string }>(`timelines/${id}/delete`, {});
}
export function restoreTimeline(id: string, deleted_at: string) {
  return postTool<{ timeline: Timeline; periods: Period[] }>(`timelines/${id}/undo-delete`, {
    deleted_at,
  });
}

export interface PeriodResult {
  task: Task;
  period: Period | null;
}

/** A new Task with its Period. Sent again with the same ID it changes nothing. */
export function createPlannedTask(timeline: string, id: string, title: string, days: PeriodDays) {
  return postTool<PeriodResult>(`timelines/${timeline}/tasks`, { id, title, ...days });
}
/** Two empty days remove the Period. `undo` goes back to the server as it came. */
export function changePeriod(task: string, timeline: string, days: PeriodDays) {
  return postTool<PeriodResult & { undo: unknown }>(`tasks/${task}/period`, { timeline, ...days });
}
export function undoPeriodChange(task: string, undo: unknown) {
  return postTool<PeriodResult & { applied: boolean }>(`tasks/${task}/undo-period`, { undo });
}
