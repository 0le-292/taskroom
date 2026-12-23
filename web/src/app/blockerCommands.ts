import { blockedByQuery } from '@/lib/blockedBy';
import { worksetQuery } from '@/lib/tasks';

import { queryClient } from './queryClient';

export function refreshBlockers() {
  return Promise.all(
    [blockedByQuery.queryKey, worksetQuery.queryKey].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
