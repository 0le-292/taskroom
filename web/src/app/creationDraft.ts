import { useRef, useState } from 'react';

import { queryClient } from './queryClient';

/** What a window for creating something holds. Each window adds its own fields. */
export interface CreationDraft {
  /** Stays the same for every attempt, so that a retry never creates a second entry (ADR 0002). */
  id: string;
  name: string;
  /** The last attempt failed. The server may still have stored it. */
  failed?: boolean;
}

const prefix = 'creation-draft';
queryClient.setQueryDefaults([prefix], { gcTime: Infinity });

/**
 * Draft eines Fensters zum Anlegen (#147). Jede Änderung wird gleich gemerkt: Wie das Fenster auch zugeht, beim
 * nächsten Öffnen steht es wieder so da, bis zum Neuladen der App. Nur `drop` verwirft den Draft (Cancel und
 * erfolgreiches Speichern). Erst ein Name macht einen Draft; eine Farbe allein hält auch keine neue Fassung auf.
 *
 * `place`: Fenster und Ort, z. B. das Project. Ohne `place` (Umbenennen, Bearbeiten, Löschen) wird nichts gemerkt.
 */
export function useCreationDraft<T extends CreationDraft>(
  place: readonly string[] | undefined,
  start: () => T,
) {
  const key = [prefix, ...(place ?? [])];
  const [fresh] = useState(start);
  const [draft, setDraft] = useState<T>(() => (place && queryClient.getQueryData<T>(key)) ?? fresh);
  // An answer can arrive after further changes.
  const latest = useRef(draft);

  function drop(): void {
    queryClient.removeQueries({ queryKey: key, exact: true });
  }

  function update(patch: Partial<T>): void {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    if (!place) return;
    // A name suggested by the window counts once the user has tried to save it.
    if (next.name.trim() && (next.name !== fresh.name || next.failed))
      queryClient.setQueryData(key, next);
    else drop();
  }

  return { draft, update, drop };
}
