import { queryOptions } from '@tanstack/react-query';

import { ensureReadable, withAuthGuard } from './auth';
import { AuthLostError, classifyError, endsSession } from './errors';
import { pb } from './pb';
import type { NewTask, TaskBackend, TaskPatch } from './taskActions';
import { doneListStart } from './workset';

/** Name der Collection, wie in `server/migrations`. */
export const tasksCollection = 'tasks';

export type TaskStatus = 'open' | 'done';
export type TaskAvailability = 'available' | 'planned' | 'waiting' | 'snoozed';

/** Hoechstlaenge eines Titels (GLOSSARY.md, Title; server/migrations). */
export const TITLE_MAX_LENGTH = 500;

/** Eine Task, wie der Server sie liefert (Spec M1, Datenmodell). */
export interface Task {
  id: string;
  owner: string;
  title: string;
  status: TaskStatus;
  availability: TaskAvailability;
  /** Leer, solange nicht erledigt. Setzt der Server. */
  completed_at: string;
  /** Leer, solange nicht im Trash. Setzt der Server. */
  deleted_at: string;
  created: string;
  updated: string;
}

/**
 * Fuehrt eine Anfrage nur mit gueltiger Anmeldung aus (Schranke aus auth.ts). Beendet eine
 * Antwort die Sitzung (401), wird abgemeldet; Netz- und Serverfehler melden nie ab.
 */
async function guarded<T>(run: () => Promise<T>): Promise<T> {
  const gate = await ensureReadable();
  if (!gate.ok) {
    throw new AuthLostError();
  }
  try {
    return await withAuthGuard(run);
  } catch (error) {
    if (endsSession(classifyError(error))) {
      pb.authStore.clear();
    }
    throw error;
  }
}

/**
 * Liest den Arbeitsbestand (workset.ts): alle offenen Tasks, die der letzten 7 Tage erledigten und
 * alle im Trash. Inbox, Done list und Trash leitet die App daraus ab.
 */
export function fetchWorkset(now: Date = new Date()): Promise<Task[]> {
  return guarded(() =>
    pb.collection(tasksCollection).getFullList<Task>({
      filter: pb.filter('status = "open" || deleted_at != "" || completed_at >= {:start}', {
        start: doneListStart(now),
      }),
      sort: '-created,-id',
    }),
  );
}

export const worksetQueryKey = ['tasks', 'workset'] as const;

export const worksetQuery = queryOptions({
  queryKey: worksetQueryKey,
  queryFn: () => fetchWorkset(),
});

/** Die Schnittstelle fuer die Aktionen (taskActions.ts) ueber PocketBase. */
export const pbBackend: TaskBackend = {
  create: (data: NewTask) =>
    guarded(() =>
      pb
        .collection(tasksCollection)
        .create<Task>({ ...data, status: 'open', availability: 'available' }),
    ),
  getOne: (id: string) => guarded(() => pb.collection(tasksCollection).getOne<Task>(id)),
  update: (id: string, patch: TaskPatch) =>
    guarded(() => pb.collection(tasksCollection).update<Task>(id, patch)),
};

/** Die ID des angemeldeten Nutzers, Eigentuemer neuer Tasks. */
export function currentUserId(): string {
  return pb.authStore.record?.id ?? '';
}
