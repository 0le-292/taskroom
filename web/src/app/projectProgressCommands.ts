import { pauseProjectProgressReads, projectProgressQuery } from '@/lib/projectProgress';
import type { Task } from '@/lib/tasks';

import { queryClient } from './queryClient';

const progressQuery = { queryKey: projectProgressQuery.queryKey, exact: true };

/** Read the server totals again even if a response was lost or another device made a change. */
export async function withProjectProgressChange<T>(run: () => Promise<T>): Promise<T> {
  const { first, resume } = pauseProjectProgressReads();
  try {
    if (first) await queryClient.cancelQueries(progressQuery);
    return await run();
  } finally {
    if (resume()) void queryClient.invalidateQueries(progressQuery);
  }
}

/** Adjust the visible server totals for one known Task change while its write is in flight. */
export function showProjectProgressChange(before: Task | undefined, after: Task | undefined): void {
  const from = before?.deleted_at === '' ? before.project : '';
  const to = after?.deleted_at === '' ? after.project : '';
  const fromDone = before?.status === 'done';
  const toDone = after?.status === 'done';
  if ((!from && !to) || (from === to && fromDone === toDone)) return;

  queryClient.setQueryData(projectProgressQuery.queryKey, (projects) =>
    projects?.map((project) => {
      if (project.id !== from && project.id !== to) return project;
      const total = project.total + Number(project.id === to) - Number(project.id === from);
      const done =
        project.done +
        Number(project.id === to && toDone) -
        Number(project.id === from && fromDone);
      // A newer change may have reached the server from another device. Its next read wins.
      return done >= 0 && done <= total ? { ...project, total, done } : project;
    }),
  );
}
