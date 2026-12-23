import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import { blockersCollection, type BlockedBy } from './blockers';
import { pb } from './pb';
import { createOnce } from './taskContent';
import { withTimeLimit } from './timeLimit';

// Loops can pass through old completed tasks and Trash.
export const blockedByQuery = queryOptions({
  queryKey: ['blockers'],
  queryFn: ({ signal }) =>
    authenticatedRequest(() =>
      pb.collection(blockersCollection).getFullList<BlockedBy>({ sort: 'created,id', signal }),
    ),
});

export function createBlockedBy(id: string, task: string, blocker: string): Promise<BlockedBy> {
  return withTimeLimit((signal) =>
    createOnce<BlockedBy>(blockersCollection, { id, task, blocker }, signal),
  );
}

export function deleteBlockedBy(id: string): Promise<void> {
  return withTimeLimit((signal) =>
    authenticatedRequest(async () => {
      try {
        await pb.collection(blockersCollection).delete(id, { signal });
      } catch (error) {
        if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
      }
    }),
  );
}
