import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import { blockersCollection, type BlockedBy } from './blockers';
import { pb } from './pb';
import { currentUserId } from './tasks';

import { withTimeLimit } from './timeLimit';

// Loops can pass through old completed tasks and Trash.
export const blockedByQuery = queryOptions({
  queryKey: ['blockers'],
  queryFn: ({ signal }) =>
    authenticatedRequest(() =>
      pb.collection(blockersCollection).getFullList<BlockedBy>({ sort: 'created,id', signal }),
    ),
});

export function addBlocker(id: string, task: string, blocker: string) {
  return withTimeLimit((signal) =>
    authenticatedRequest(async () => {
      const collection = pb.collection(blockersCollection);
      try {
        await collection.create({ id, owner: currentUserId(), task, blocker }, { signal });
      } catch (error) {
        // The response may have been lost after the server saved this pair.
        const saved = await collection.getOne<BlockedBy>(id, { signal }).catch(() => undefined);
        if (saved?.task !== task || saved.blocker !== blocker) throw error;
      }
    }),
  );
}

export function removeBlocker(id: string) {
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
