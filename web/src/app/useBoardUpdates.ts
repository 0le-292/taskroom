import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import type { RecordSubscription } from 'pocketbase';
import { useEffect } from 'react';

import { blockedByQuery } from '@/lib/blockedBy';
import { blockersCollection } from '@/lib/blockers';
import { boardDataQuery } from '@/lib/boardRecords';
import { boardsCollection, cardsCollection, columnsCollection, type Card } from '@/lib/boards';
import { checklistCollection } from '@/lib/checklist';
import { checklistQueryKey, openChecklistsQuery } from '@/lib/checklistItems';
import { matricesCollection, matrixCardsCollection } from '@/lib/matrix';
import { matrixDataQuery } from '@/lib/matrixRecords';
import { periodsCollection, timelinesCollection } from '@/lib/timeline';
import { timelineDataQuery } from '@/lib/timelineRecords';
import { pb } from '@/lib/pb';
import {
  allDoneQuery,
  projectProgressQuery,
  projectsCollection,
  projectsQuery,
  tasksCollection,
  type Task,
  worksetQuery,
} from '@/lib/tasks';
import { tepsQuery } from '@/lib/tepRecords';
import { tepsCollection } from '@/lib/teps';
import { withTask } from '@/lib/workset';

import { ownChange } from './ownChanges';
import { reloadWorkset } from './taskCommands';

const boardTopics = [boardsCollection, columnsCollection, cardsCollection].map(
  (collection) => [collection, [boardDataQuery.queryKey]] as const,
);
// The Task determines the visible column, even when the Card itself never changes.
const detailTopics = [
  [tasksCollection, [['tasks']]],
  [checklistCollection, [checklistQueryKey]],
] as const;
const projectTopics = [
  [tasksCollection, [projectProgressQuery.queryKey, worksetQuery.queryKey, allDoneQuery.queryKey]],
  [blockersCollection, [blockedByQuery.queryKey]],
  [checklistCollection, [openChecklistsQuery.queryKey]],
  [projectsCollection, [projectsQuery.queryKey]],
] as const;
const openBoardTopics = [
  [tasksCollection, [['tasks'], projectProgressQuery.queryKey, openChecklistsQuery.queryKey]],
  [projectsCollection, [projectsQuery.queryKey]],
  [blockersCollection, [blockedByQuery.queryKey]],
  [checklistCollection, [checklistQueryKey]],
] as const;

/** Live project rows follow step changes without refreshing unrelated Inbox fields. */
function changesProjectStep(previous: Task | undefined, task: Task): boolean {
  if (!previous?.project && !task.project) return false;
  return (
    previous?.project !== task.project ||
    previous.status !== task.status ||
    previous.deleted_at !== task.deleted_at ||
    previous.availability !== task.availability ||
    previous.title !== task.title ||
    previous.due_date !== task.due_date
  );
}

/** The SDK reconnects by itself, but gives up if the very first connection fails. */
const RECONNECT_AFTER_MS = 5_000;

/** Part of the SDK, but not of its types. `useBoardUpdates.topics.test.tsx` notices if it disappears. */
const sdkListeners = pb.realtime as unknown as { addAllSubscriptionListeners(): void };

/**
 * Topics added while the SDK is still registering the previous ones never reach the server, although
 * `subscribe` reports success (0.27; an open Board then missed every Task change). Removing a topic that
 * does not exist makes it send whatever is missing, and nothing otherwise. A second listener for a topic
 * the server already knows is then still not attached, for example if the project list turns into a Board
 * in that moment. Attaching all of them again is harmless: none is ever attached twice.
 */
async function sendMissedTopics(): Promise<void> {
  await pb.realtime.unsubscribe('none');
  sdkListeners.addAllSubscriptionListeners();
}

const topicsByView = {
  list: [
    ...boardTopics,
    [matricesCollection, [matrixDataQuery.queryKey]] as const,
    [matrixCardsCollection, [matrixDataQuery.queryKey]] as const,
    [timelinesCollection, [timelineDataQuery.queryKey]] as const,
    [periodsCollection, [timelineDataQuery.queryKey]] as const,
    [tepsCollection, [tepsQuery.queryKey]] as const,
  ],
  projects: projectTopics,
  board: openBoardTopics,
  details: detailTopics,
};

/** Invalidate whole queries after a commit so cascades and reordering are read together. */
export function useBoardUpdates(scope: keyof typeof topicsByView | false): void {
  const client = useQueryClient();
  useEffect(() => {
    if (!scope) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let reconnect: ReturnType<typeof setTimeout>;
    const dirty = new Set<QueryKey>();
    const topics = topicsByView[scope];

    async function reload(queryKey: QueryKey): Promise<void> {
      if (queryKey === worksetQuery.queryKey || queryKey === allDoneQuery.queryKey) {
        // An initial read may predate the subscription. Let it finish first so a failure
        // keeps its retry button and a successful but outdated response can be replaced.
        const query = client.getQueryCache().find({ queryKey });
        if (query?.state.status === 'pending') await query.promise?.catch(() => undefined);
        if (!active || query?.state.status !== 'success') return;
        if (queryKey === worksetQuery.queryKey) {
          reloadWorkset();
          return;
        }
      }
      const filter = { queryKey, exact: queryKey === projectsQuery.queryKey };
      // Invalidating alone reuses an in-flight first read, which may predate the change.
      await client.cancelQueries({
        ...filter,
        fetchStatus: 'fetching',
        predicate: (query) => query.state.data === undefined,
      });
      if (active) await client.invalidateQueries(filter);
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

    // Repeat creates or removes a second task even outside a project.
    const repeatKeys = [worksetQuery.queryKey, openChecklistsQuery.queryKey, allDoneQuery.queryKey];
    let wasConnected = pb.realtime.isConnected;
    const refreshAll = () => refresh(topics.flatMap(([, keys]): readonly QueryKey[] => keys));
    const subscriptions = [
      // Keep other Inbox edits on their normal save path.
      ...(scope === 'list'
        ? [
            pb.realtime.subscribe(`${tasksCollection}/*`, () => refresh(repeatKeys), {
              filter: 'repeat != "" || next_task != ""',
            }),
          ]
        : []),
      ...topics.map(([collection, keys]) =>
        pb.realtime.subscribe(`${collection}/*`, (event: RecordSubscription<unknown>) => {
          // A lost response to our own Delete must leave its dialog open so it can be retried.
          if (collection === projectsCollection && event.action !== 'update') return;
          // A card can arrive while switching subscriptions from the project list to a board.
          // Catch up if we missed the corresponding task on the other connection.
          if (
            [cardsCollection, matrixCardsCollection, periodsCollection].includes(collection) &&
            event.action === 'create'
          ) {
            const card = event.record as Card;
            const tasks = client.getQueryData(worksetQuery.queryKey);
            if (!tasks?.some((task) => task.id === card.task)) refresh([worksetQuery.queryKey]);
          }
          if (scope === 'projects' && collection === tasksCollection) {
            if (event.action === 'delete') {
              refresh(keys);
              return;
            }
            const task = event.record as Task;
            const tasks = client.getQueryData(worksetQuery.queryKey);
            const previous = tasks?.find(({ id }) => id === task.id);
            if (previous && previous.updated > task.updated) return;
            if (changesProjectStep(previous, task)) {
              // The animation marker outlives the write. A second device can change the same Task
              // just after Undo. Reconcile after pending writes instead of losing that update.
              const own = ownChange(task.id);
              if (!own && tasks) client.setQueryData(worksetQuery.queryKey, withTask(tasks, task));
              // An in-flight read may also predate the change and bring the old step back.
              if (own || client.isFetching({ queryKey: worksetQuery.queryKey, exact: true })) {
                refresh([worksetQuery.queryKey]);
              }
            }
            // Otherwise only reconnects need the full Workset. Done can include older tasks outside it.
            refresh([projectProgressQuery.queryKey, allDoneQuery.queryKey]);
            return;
          }
          refresh(keys);
        }),
      ),
      pb.realtime.subscribe('PB_CONNECT', () => {
        // Also after every later reconnect.
        void sendMissedTopics().then(refreshAll, refreshAll);
        // Another device may have completed a repeating task in between.
        if (wasConnected && scope === 'list') refresh(repeatKeys);
        wasConnected = true;
      }),
    ];
    function whenConnected(subscribed: Promise<unknown>): void {
      // The first reads may have run before the subscription was registered.
      void subscribed.then(sendMissedTopics).then(refreshAll, () => {
        if (!active) return;
        reconnect = setTimeout(() => {
          // Any new subscription connects again and also revives the ones above.
          whenConnected(
            pb.realtime
              .subscribe('PB_CONNECT', () => undefined)
              .then((unsubscribe) => unsubscribe()),
          );
        }, RECONNECT_AFTER_MS);
      });
    }
    whenConnected(Promise.all(subscriptions));

    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(reconnect);
      for (const subscribed of subscriptions) {
        void subscribed.then((unsubscribe) => unsubscribe()).catch(() => undefined);
      }
    };
  }, [client, scope]);
}
