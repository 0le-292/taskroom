import { queryOptions } from '@tanstack/react-query';
import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { currentUserId } from './tasks';
import { tepsCollection, type Tep } from './teps';

const records = () => pb.collection(tepsCollection);
export const tepsQuery = queryOptions({
  queryKey: [tepsCollection],
  queryFn: () => authenticatedRequest(() => records().getFullList<Tep>({ sort: 'created,id' })),
});

export function saveTep(id: string, fields: Pick<Tep, 'days' | 'title'>, existing?: Tep) {
  return authenticatedRequest(async () => {
    if (existing) {
      const patch: Partial<typeof fields> = {};
      if (fields.title !== existing.title) patch.title = fields.title;
      if (fields.days.join() !== existing.days.join()) patch.days = fields.days;
      return records().update<Tep>(id, patch);
    }
    try {
      return await records().create<Tep>({ ...fields, id, owner: currentUserId() });
    } catch (error) {
      // The first save may have succeeded even if its response was lost.
      const saved = await records()
        .getOne<Tep>(id)
        .catch(() => undefined);
      if (!saved) throw error;
      return saved.title === fields.title && saved.days.join() === fields.days.join()
        ? saved
        : records().update<Tep>(id, fields);
    }
  });
}
export function pauseTep(id: string, paused: boolean) {
  return authenticatedRequest(() => records().update<Tep>(id, { paused }));
}
export function deleteTep(id: string) {
  return authenticatedRequest(() => records().delete(id));
}
export function checkTep(id: string, day: string, done: boolean) {
  return authenticatedRequest(() =>
    pb.send<{ tep: Tep }>(`/api/taskroom/teps/${id}/check`, {
      method: 'POST',
      body: { day, done },
    }),
  );
}
