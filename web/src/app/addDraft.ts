import type { QueryKey } from '@tanstack/react-query';

import { newTaskId } from '@/lib/taskActions';
import type { NewEntry } from '@/lib/taskContent';

import { queryClient } from './queryClient';

/**
 * Draft des Eingabefelds am Ende einer Liste (Add item, Add task). Enter macht das Feld sofort für den
 * nächsten Eintrag frei; Abgeschicktes geht der Reihe nach hinaus. Der Draft bleibt für die Sitzung
 * erhalten, auch beim Wechseln der Ansicht.
 */
export interface AddDraft {
  text: string;
  /** Abgeschickt, der Reihe nach; der erste ist gerade unterwegs. */
  sending: NewEntry[];
  /** Gescheiterter Versuch, der auf dem Server doch angekommen sein kann. */
  retry?: NewEntry | undefined;
  failed: boolean;
  /** Zählt, wie oft Abgeschicktes ins Feld zurückkam; das Feld übernimmt dann `text`. */
  returned: number;
}

/** Die Liste, an die das Feld anhängt. */
export interface AddTarget {
  draftKey: QueryKey;
  /** Steht der Eintrag schon in der Liste? */
  isListed: (id: string) => boolean;
  /** Speichert und zeigt den Eintrag; mit derselben ID wiederholbar (ADR 0002). */
  add: (entry: NewEntry) => Promise<void>;
}

const emptyDraft: AddDraft = { text: '', sending: [], failed: false, returned: 0 };

function patchDraft(key: QueryKey, patch: (draft: AddDraft) => Partial<AddDraft>): AddDraft {
  const draft = queryClient.getQueryData<AddDraft>(key) ?? emptyDraft;
  const next = { ...draft, ...patch(draft) };
  queryClient.setQueryData<AddDraft>(key, next);
  return next;
}

export function changeAddDraft({ draftKey, isListed }: AddTarget, text: string): void {
  patchDraft(draftKey, ({ retry, failed }) => {
    // Emptied, or the earlier attempt is in the list after all: further typing is a new entry.
    const settled = text === '' || (retry !== undefined && isListed(retry.id));
    return settled ? { text, retry: undefined, failed: false } : { text, retry, failed };
  });
}

/**
 * Legt den Text als Eintrag an und macht das Feld sofort für den nächsten frei. Scheitert ein Eintrag,
 * kommt alles noch nicht Gespeicherte zurück ins Feld. Meldet, ob alles gespeichert wurde.
 */
export async function submitAddDraft({ draftKey, add }: AddTarget): Promise<boolean> {
  const draft = queryClient.getQueryData<AddDraft>(draftKey);
  const title = draft?.text.trim();
  if (!draft || !title) return true;

  const { retry } = draft;
  const added: NewEntry = {
    id: retry?.id ?? newTaskId(),
    title,
    changed: retry !== undefined && (retry.changed || retry.title !== title),
  };
  patchDraft(draftKey, ({ sending }) => ({
    text: '',
    sending: [...sending, added],
    retry: undefined,
    failed: false,
  }));
  // The submission that is already running also sends this one.
  if (draft.sending.length > 0) return true;

  let next: NewEntry | undefined = added;
  while (next) {
    const current: NewEntry = next;
    try {
      await add(current);
    } catch {
      patchDraft(draftKey, ({ text, sending, returned }) => ({
        text: [...sending.map((entry) => entry.title), text.trim()].filter(Boolean).join(' '),
        sending: [],
        retry: current,
        failed: true,
        returned: returned + 1,
      }));
      return false;
    }
    next = patchDraft(draftKey, ({ sending }) => ({ sending: sending.slice(1) })).sending[0];
  }
  return true;
}
