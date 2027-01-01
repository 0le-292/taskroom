import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';
import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { currentUserId } from './tasks';
import { withTimeLimit } from './timeLimit';
import { tepsCollection, type Tep } from './teps';

const records = () => pb.collection(tepsCollection);
export const tepsQuery = queryOptions({
  queryKey: [tepsCollection],
  queryFn: () => authenticatedRequest(() => records().getFullList<Tep>({ sort: 'created,id' })),
});

export type TepFields = Pick<Tep, 'days' | 'title'>;

function changedFields(before: TepFields, after: TepFields) {
  const patch: Partial<TepFields> = {};
  if (after.title !== before.title) patch.title = after.title;
  if (after.days.join() !== before.days.join()) patch.days = after.days;
  return patch;
}

const change = <T>(send: (signal: AbortSignal) => Promise<T>) =>
  withTimeLimit((signal) => authenticatedRequest(() => send(signal)));

export function saveTep(
  id: string,
  fields: TepFields,
  existing: Tep | undefined,
  firstDraft: TepFields,
) {
  return change(async (signal) => {
    if (existing) return records().update<Tep>(id, changedFields(existing, fields), { signal });
    try {
      return await records().create<Tep>({ ...fields, id, owner: currentUserId() }, { signal });
    } catch (error) {
      if (signal.aborted) throw error;
      // If the original create succeeded, only apply corrections made here since then.
      const saved = await records()
        .getOne<Tep>(id, { signal })
        .catch(() => undefined);
      if (!saved) throw error;
      const patch = changedFields(firstDraft, fields);
      return Object.keys(patch).length ? records().update<Tep>(id, patch, { signal }) : saved;
    }
  });
}

export function pauseTep(id: string, paused: boolean) {
  return change((signal) => records().update<Tep>(id, { paused }, { signal }));
}
export function deleteTep(id: string) {
  return change(async (signal) => {
    try {
      await records().delete(id, { signal });
    } catch (error) {
      // A retry after a lost response may find the TEP already gone.
      if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
    }
  });
}
export function checkTep(id: string, day: string, done: boolean) {
  return change((signal) =>
    pb.send<{ tep: Tep }>(`/api/taskroom/teps/${id}/check`, {
      method: 'POST',
      body: { day, done },
      signal,
    }),
  );
}
