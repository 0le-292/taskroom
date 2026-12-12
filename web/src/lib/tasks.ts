import { queryOptions } from '@tanstack/react-query';

import { ensureReadable, withAuthGuard } from './auth';
import { AuthLostError } from './errors';
import { pb } from './pb';

/** Name der Collection, wie in `server/migrations`. */
export const tasksCollection = 'tasks';

export type TaskStatus = 'open' | 'done';
export type TaskAvailability = 'available' | 'planned' | 'waiting' | 'snoozed';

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

/** Filter der Inbox (GLOSSARY.md): offen, verfuegbar, nicht im Trash. */
export const inboxFilter = 'status = "open" && availability = "available" && deleted_at = ""';

/** Liest die Inbox, neueste Task oben. Ohne gueltige Anmeldung wird nichts angefragt. */
export async function fetchInbox(): Promise<Task[]> {
  const gate = await ensureReadable();
  if (!gate.ok) {
    throw new AuthLostError();
  }
  return withAuthGuard(() =>
    pb.collection(tasksCollection).getFullList<Task>({
      filter: inboxFilter,
      sort: '-created,-id',
    }),
  );
}

export const inboxQuery = queryOptions({
  queryKey: ['tasks', 'inbox'],
  queryFn: fetchInbox,
});
