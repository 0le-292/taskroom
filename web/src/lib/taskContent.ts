import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { currentUserId } from './tasks';

/** Gemeinsames Verhalten von Checklist items und Progress updates auf dem Weg zum Server. */

/**
 * Legt einen Eintrag mit der ID aus der App an, wiederholbar nach einer verlorenen Antwort
 * (ADR 0002): War ein früherer Versuch doch angekommen, gilt der gespeicherte Eintrag.
 */
export function createOnce<T extends { id: string; task: string }>(
  collection: string,
  record: Partial<T> & Pick<T, 'id' | 'task'>,
): Promise<T> {
  return authenticatedRequest(async () => {
    const records = pb.collection(collection);
    try {
      return await records.create<T>({ ...record, owner: currentUserId() });
    } catch (error) {
      // Confirm a recovered creation without overwriting subsequent edits.
      const saved = await records.getOne<T>(record.id).catch(() => undefined);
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
