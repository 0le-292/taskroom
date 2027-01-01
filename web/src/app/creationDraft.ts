import { useEffect, useRef, useState } from 'react';

import { queryClient } from './queryClient';

/** What a window for creating something holds. Each window adds its own fields. */
export interface CreationDraft {
  /** Stays the same for every attempt, so that a retry never creates a second entry (ADR 0002). */
  id: string;
  name: string;
  /** The last attempt failed. The server may still have stored it. */
  failed?: boolean;
  /** What was sent before, in the form the window needs for a retry. */
  sent?: unknown;
}

const prefix = 'creation-draft';
queryClient.setQueryDefaults([prefix], { gcTime: Infinity });

/**
 * Draft eines Fensters zum Anlegen (#147). Jede Änderung wird gleich gemerkt: Wie das Fenster auch zugeht, beim
 * nächsten Öffnen steht es wieder so da, bis zum Neuladen der App. `drop` verwirft den Draft, bei Cancel und nach dem
 * Speichern. Erst ein Name macht einen Draft, und wer ihn leert, verwirft ihn auch. Ohne Draft wird nichts aufgehalten.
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
  // An answer can arrive after further changes, or after leaving with Back. By then the draft may have been
  // discarded, changed in a reopened window or replaced by a new one. All of that goes before the late answer.
  const latest = useRef(draft);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  function drop(): void {
    if (open.current || queryClient.getQueryData<T>(key) === latest.current) {
      queryClient.removeQueries({ queryKey: key, exact: true });
    }
  }

  function update(patch: Partial<T>): void {
    const current = open.current ? latest.current : queryClient.getQueryData<T>(key);
    if (current?.id !== latest.current.id) return;
    const next = { ...current, ...patch };
    latest.current = next;
    setDraft(next);
    if (!place) return;
    // A name suggested by the window counts once the user has tried to save it.
    if (next.name.trim() && (next.name !== fresh.name || next.sent !== undefined)) {
      queryClient.setQueryData<T>(key, next);
      // The cache may keep its own equal object.
      latest.current = queryClient.getQueryData<T>(key) ?? next;
    } else drop();
  }

  return { draft, update, drop };
}

/**
 * Drops the drafts whose place has all these parts. The Project or Board is gone, or its only timeline is already
 * there: No window leads to them any more, but they would hold up a new version.
 */
export function dropDraftsIn(...place: string[]): void {
  queryClient.removeQueries({
    queryKey: [prefix],
    predicate: ({ queryKey }) => place.every((part) => queryKey.includes(part)),
  });
}
