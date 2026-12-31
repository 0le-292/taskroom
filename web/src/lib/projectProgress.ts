import { queryOptions } from '@tanstack/react-query';

import { authenticatedRequest } from './auth';
import { pb } from './pb';

export interface ProjectProgress {
  id: string;
  done: number;
  total: number;
}

let writes = 0;
let idle: Promise<void>;
let notifyIdle: () => void;

/** Wait for writes whose pending changes are already reflected in the visible totals. */
export function pauseProjectProgressReads() {
  const first = writes++ === 0;
  if (first) idle = new Promise((resolve) => (notifyIdle = resolve));
  return {
    first,
    resume: () => {
      if (--writes !== 0) return false;
      notifyIdle();
      return true;
    },
  };
}

export const projectProgressQuery = queryOptions({
  queryKey: ['projects', 'progress'],
  gcTime: 0,
  queryFn: async ({ signal }) => {
    while (writes > 0) {
      await idle;
      signal.throwIfAborted();
    }
    return authenticatedRequest(async () => {
      const { projects } = await pb.send<{ projects: ProjectProgress[] }>(
        '/api/taskroom/project-progress',
        { signal, cache: 'no-store' },
      );
      return projects;
    });
  },
});
