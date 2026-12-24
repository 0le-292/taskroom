import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { currentUserId } from './tasks';

/** Gemeinsames Verhalten von Checklist items, Progress updates und Blocked by auf dem Weg zum Server. */

/** Neuer Eintrag aus einem Eingabefeld, mit der ID aus der App (ADR 0002). */
export interface NewEntry {
  id: string;
  title: string;
  /** Der Text wurde nach einem früheren Versuch mit dieser ID geändert. */
  changed: boolean;
}

/**
 * Legt einen Eintrag mit der ID aus der App an, wiederholbar nach einer verlorenen Antwort
 * (ADR 0002): War ein früherer Versuch doch angekommen, gilt der gespeicherte Eintrag.
 */
export function createOnce<T extends { id: string; task: string }>(
  collection: string,
  record: Partial<T> & Pick<T, 'id' | 'task'>,
  signal?: AbortSignal,
): Promise<T> {
  return authenticatedRequest(async () => {
    const records = pb.collection(collection);
    const options = { signal: signal ?? null };
    try {
      return await records.create<T>({ ...record, owner: currentUserId() }, options);
    } catch (error) {
      // Confirm a recovered creation without overwriting subsequent edits.
      const saved = await records.getOne<T>(record.id, options).catch(() => undefined);
      if (saved?.task !== record.task) throw error;
      return saved;
    }
  });
}

/** Löscht und liefert genau die gelöschte Fassung für Undo; `undefined`, wenn sie schon weg war. */
export function deleteForUndo<T>(
  kind: 'checklist-items' | 'progress-updates',
  id: string,
): Promise<T | undefined> {
  return authenticatedRequest(async () => {
    try {
      return await pb.send<T>(`/api/taskroom/${kind}/${id}`, { method: 'DELETE' });
    } catch (error) {
      if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
    }
  });
}
