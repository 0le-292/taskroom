import { useQuery } from '@tanstack/react-query';

import { boardDataQuery } from '@/lib/boardRecords';
import type { BoardData } from '@/lib/boards';

/** Share the complete snapshot without refreshing it for every row or disclosure. */
export function useBoardData(enabled = true): BoardData | undefined {
  const boards = useQuery({ ...boardDataQuery, enabled, refetchOnMount: false });
  return boards.isSuccess ? boards.data : undefined;
}
