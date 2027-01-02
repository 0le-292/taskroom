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
 *
 * `arrivedAs`: Ist ein gescheiterter Versuch doch angekommen, der Name, unter dem er dasteht. Dann beginnt das Fenster beim
 * nächsten Öffnen einen neuen Eintrag, sonst überschriebe der den vorhandenen. Nur ein seitdem geänderter Name bleibt stehen.
 */
export function useCreationDraft<T extends CreationDraft>(
  place: readonly string[] | undefined,
  start: () => T,
  arrivedAs?: (draft: T) => string | undefined,
) {
  const [key] = useState(() => place && [prefix, ...place]);
  const [fresh] = useState(start);
  const [draft, setDraft] = useState<T>(() => {
    const kept = key && queryClient.getQueryData<T>(key);
    if (!kept) return fresh;
    const arrived = arrivedAs?.(kept);
    if (arrived === undefined) return kept;
    return kept.name.trim() === arrived ? fresh : { ...fresh, name: kept.name };
  });
  // An answer can arrive after further changes, or after leaving with Back. By then the draft may have been
  // discarded, changed in a reopened window or replaced by a new one. All of that goes before the late answer.
  const latest = useRef(draft);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    const kept = key && queryClient.getQueryData<T>(key);
    // Its entry has arrived (see above), so the draft left behind is a new one or none.
    if (kept && kept.id !== latest.current.id) {
      if (latest.current.name) queryClient.setQueryData<T>(key, latest.current);
      else queryClient.removeQueries({ queryKey: key, exact: true });
    }
    return () => {
      open.current = false;
    };
  }, [key]);

  function drop(): void {
    if (key && (open.current || queryClient.getQueryData<T>(key) === latest.current)) {
      queryClient.removeQueries({ queryKey: key, exact: true });
    }
  }

  function update(patch: Partial<T>): void {
    const current = open.current || !key ? latest.current : queryClient.getQueryData<T>(key);
    if (current?.id !== latest.current.id) return;
    // Emptied: what follows is a new entry and must not overwrite one that an earlier attempt may have stored.
    const emptied = key && patch.name !== undefined && !patch.name.trim();
    const next = emptied
      ? { ...current, failed: false, sent: undefined, ...patch, id: start().id }
      : { ...current, ...patch };
    latest.current = next;
    setDraft(next);
    if (!key) return;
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
