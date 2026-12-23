import type { UseQueryResult } from '@tanstack/react-query';
import { createContext, useContext } from 'react';

import type { BlockedBy } from '@/lib/blockers';
import type { Task } from '@/lib/tasks';

/**
 * Tasks und Verbindungen für alle Zeilen, einmal im AppShell geladen. Eine eigene Abfrage je Zeile würde
 * beim Aufklappen jeder Gruppe neu laden.
 */
export const BlockerContext = createContext<{
  workset: UseQueryResult<Task[]>;
  pairs: UseQueryResult<BlockedBy[]>;
} | null>(null);

export function useBlockerContext() {
  const context = useContext(BlockerContext);
  if (!context) throw new Error('Missing BlockerContext');
  const { workset, pairs } = context;
  return {
    workset,
    pairs,
    tasks: workset.data ?? [],
    blockedBy: pairs.isError ? undefined : pairs.data,
  };
}
