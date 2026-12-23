import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { checklistOf, type ChecklistItem } from '@/lib/checklist';
import { checklistQuery, openChecklistsQuery } from '@/lib/checklistItems';

import { queryClient } from './queryClient';

/** Die Checklist einer Task in ihrer Reihenfolge. */
export function useChecklist(taskId: string): UseQueryResult<ChecklistItem[]> {
  return useQuery({
    ...checklistQuery(taskId),
    // The rows already know the items of open Tasks. Without any, the answer may still differ.
    initialData: () => {
      const items = checklistOf(
        queryClient.getQueryData(openChecklistsQuery.queryKey) ?? [],
        taskId,
      );
      return items.length > 0 ? items : undefined;
    },
    initialDataUpdatedAt: 0,
  });
}
