import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { blockedByQuery } from '@/lib/blockedBy';
import { blockersCollection } from '@/lib/blockers';
import { boardDataQuery } from '@/lib/boardRecords';
import { boardsCollection, cardsCollection, columnsCollection } from '@/lib/boards';
import { checklistCollection } from '@/lib/checklist';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { pb } from '@/lib/pb';
import { tasksCollection } from '@/lib/tasks';

const boardTopics = [boardsCollection, columnsCollection, cardsCollection].map(
  (collection) => [collection, [boardDataQuery.queryKey]] as const,
);
// The Task determines the visible column, even when the Card itself never changes.
const detailTopics = [...boardTopics, [tasksCollection, [['tasks']]]] as const;
const openBoardTopics = [
  ...boardTopics,
  [tasksCollection, [['tasks'], openChecklistsQuery.queryKey]],
  [blockersCollection, [blockedByQuery.queryKey]],
  [checklistCollection, [openChecklistsQuery.queryKey]],
] as const;

// The existing Project list only needs board changes to keep its tabs up to date.
const topicsByView = { list: boardTopics, board: openBoardTopics, details: detailTopics };

/** Invalidate whole queries after a commit so cascades and reordering are read together. */
export function useBoardUpdates(scope: keyof typeof topicsByView | false): void {
  const client = useQueryClient();
  useEffect(() => {
    if (!scope) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const dirty = new Set<QueryKey>();
    const topics = topicsByView[scope];

    async function reload(queryKey: QueryKey): Promise<void> {
      // Invalidating alone reuses an in-flight first read, which may predate the change.
      await client.cancelQueries({
        queryKey,
        fetchStatus: 'fetching',
        predicate: (query) => query.state.data === undefined,
      });
      if (active) await client.invalidateQueries({ queryKey });
    }

    function refresh(keys: readonly QueryKey[]): void {
      if (!active) return;
      keys.forEach((key) => dirty.add(key));
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const queryKey of dirty) void reload(queryKey);
        dirty.clear();
      }, 50);
    }

    const refreshAll = () => refresh(topics.flatMap(([, keys]): readonly QueryKey[] => keys));
    const subscriptions = [
      ...topics.map(([collection, keys]) =>
        pb.realtime.subscribe(`${collection}/*`, () => refresh(keys)),
      ),
      pb.realtime.subscribe('PB_CONNECT', refreshAll),
    ];
    // The first reads may have run before the subscription was registered.
    void Promise.all(subscriptions).then(refreshAll, () => undefined);

    return () => {
      active = false;
      clearTimeout(timer);
      for (const subscribed of subscriptions) {
        void subscribed.then((unsubscribe) => unsubscribe()).catch(() => undefined);
      }
    };
  }, [client, scope]);
}
