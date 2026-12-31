import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';
import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { currentUserId } from './tasks';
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

export function saveTep(
  id: string,
  fields: TepFields,
  existing: Tep | undefined,
  firstDraft: TepFields,
) {
  return authenticatedRequest(async () => {
    if (existing) return records().update<Tep>(id, changedFields(existing, fields));
    try {
      return await records().create<Tep>({ ...fields, id, owner: currentUserId() });
    } catch (error) {
      // If the original create succeeded, only apply corrections made here since then.
      const saved = await records()
        .getOne<Tep>(id)
        .catch(() => undefined);
      if (!saved) throw error;
      const patch = changedFields(firstDraft, fields);
      return Object.keys(patch).length ? records().update<Tep>(id, patch) : saved;
    }
  });
}

export function pauseTep(id: string, paused: boolean) {
  return authenticatedRequest(() => records().update<Tep>(id, { paused }));
}
export function deleteTep(id: string) {
  return authenticatedRequest(async () => {
    try {
      await records().delete(id);
    } catch (error) {
      // A retry after a lost response may find the TEP already gone.
      if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
    }
  });
}
export function checkTep(id: string, day: string, done: boolean) {
  return authenticatedRequest(() =>
    pb.send<{ tep: Tep }>(`/api/taskroom/teps/${id}/check`, {
      method: 'POST',
      body: { day, done },
    }),
  );
}
