import type { FetchQueryOptions, QueryKey } from '@tanstack/react-query';

import { queryClient } from './queryClient';
import { showToast, type Toast } from './toast';

/**
 * Löschen mit Undo für Checklist items und Progress updates. Es gibt für sie keinen Trash: Nach dem
 * Löschen existiert der Eintrag nur noch hier, deshalb darf eine verlorene Antwort das Undo nicht
 * kosten.
 */
export function undoableRemoval<T extends { id: string; title?: string; text?: string }>({
  toast,
  remove,
  load,
  drop,
  undo,
}: {
  toast: Toast['kind'];
  /** Löscht auf dem Server und liefert die gelöschte Fassung; `undefined`, wenn sie schon weg war. */
  remove: (entry: T) => Promise<T | undefined>;
  /** Liest die aktuelle Liste vom Server, in der der Eintrag stand. */
  load: (entry: T) => Promise<readonly T[]>;
  /** Nimmt den Eintrag aus der Anzeige. */
  drop: (entry: T) => Promise<void>;
  /** Legt den Eintrag wieder an und zeigt ihn. */
  undo: (deleted: T) => Promise<void>;
}): (entry: T) => Promise<void> {
  /** Gelöscht abgeschickt, aber weder die Antwort noch die Liste kam an. */
  const unconfirmed = new Set<string>();

  /** Steht der Eintrag noch auf dem Server? `undefined`, wenn der Server nicht erreichbar ist. */
  async function stillExists(entry: T): Promise<boolean | undefined> {
    try {
      return (await load(entry)).some(({ id }) => id === entry.id);
    } catch {
      return undefined;
    }
  }

  function offerUndo(kind: Toast['kind'], deleted: T): void {
    showToast({
      kind,
      title: deleted.title ?? deleted.text,
      // The toast holds the only copy, so a failed Undo stays available.
      undo: () => void undo(deleted).catch(() => offerUndo('notSaved', deleted)),
    });
  }

  return async (entry) => {
    let deleted: T | undefined;
    try {
      deleted = await remove(entry);
      // Already gone: ours if an earlier attempt was never answered, otherwise another device's.
      if (!deleted && unconfirmed.has(entry.id)) deleted = entry;
    } catch {
      const exists = await stillExists(entry);
      if (exists !== false) {
        if (exists === undefined) unconfirmed.add(entry.id);
        showToast({ kind: 'notSaved' });
        return;
      }
      deleted = entry;
    }
    unconfirmed.delete(entry.id);
    await drop(entry);
    if (deleted) offerUndo(toast, deleted);
  };
}

/** Liest eine Liste neu vom Server, auch wenn gerade schon eine ältere Abfrage läuft. */
export async function loadCurrent<T, K extends QueryKey>(
  query: FetchQueryOptions<T, Error, T, K> & { queryKey: K },
): Promise<T> {
  // A read started before the deletion could still contain the entry.
  await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
  return queryClient.fetchQuery({ ...query, networkMode: 'always' });
}
