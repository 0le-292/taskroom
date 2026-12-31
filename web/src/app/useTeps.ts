import { useMutation, useMutationState, useQuery } from '@tanstack/react-query';

import { checkTep, pauseTep, tepsQuery } from '@/lib/tepRecords';
import type { Tep } from '@/lib/teps';

import { queryClient } from './queryClient';

const rowKey = ['teps', 'row'];
type RowAction = { id: string; day: string; done: boolean } | { id: string; paused: boolean };

export function refreshTeps() {
  return queryClient.invalidateQueries({ queryKey: tepsQuery.queryKey });
}

// Overlay local checks on the latest server data. A refresh triggered by another
// device or a different row must not undo a check that is still in flight.
export function useTeps() {
  const query = useQuery(tepsQuery);
  const pending = useMutationState({
    filters: { mutationKey: rowKey, status: 'pending' },
    select: (mutation) => mutation.state.variables as RowAction,
  });
  const rows = query.data ?? [];
  const teps = pending.length
    ? rows.map((tep) => {
        const action = pending.find((a) => a.id === tep.id);
        if (!action || !('day' in action) || tep.done.includes(action.day) === action.done)
          return tep;
        const done = action.done
          ? [...tep.done, action.day]
          : tep.done.filter((d) => d !== action.day);
        return { ...tep, done };
      })
    : rows;
  return { query, teps };
}

export function useTepAction() {
  return useMutation({
    mutationKey: rowKey,
    networkMode: 'always',
    mutationFn: async (action: RowAction): Promise<Tep> =>
      'paused' in action
        ? pauseTep(action.id, action.paused)
        : (await checkTep(action.id, action.day, action.done)).tep,
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey: tepsQuery.queryKey });
      queryClient.setQueryData(tepsQuery.queryKey, (rows) =>
        rows?.map((row) => (row.id === saved.id && row.updated <= saved.updated ? saved : row)),
      );
    },
    onSettled: () => {
      // Also reload stale days and rhythms on 409. Never delay the error message.
      void refreshTeps();
    },
  });
}
