import { useQuery } from '@tanstack/react-query';

import { boardDataQuery } from '@/lib/boardRecords';
import type { BoardData } from '@/lib/boards';

/** Share the complete snapshot without refreshing it for every row or disclosure. */
export function useBoardData(enabled = true): BoardData | undefined {
  // Realtime can invalidate the snapshot while no open project task is on screen.
  // Read it on the next visit, but reuse it between invalidations.
  const boards = useQuery({ ...boardDataQuery, enabled, staleTime: Infinity });
  return boards.isSuccess ? boards.data : undefined;
}
