import { queryClient } from './queryClient';
import { saveTaskNote, type NoteResult } from './taskCommands';
import { showToast } from './toast';

/**
 * Noch nicht gespeicherter Text einer Note (GLOSSARY.md, Draft). Er bleibt für die Sitzung im
 * Speicher, auch beim Wechseln der Task. Der Server überschreibt nie still, was inzwischen woanders
 * gespeichert wurde; dann wählt der Nutzer (Spec M3, User Story 3).
 */
export interface NoteDraft {
  text: string;
  /** Der gespeicherte Text, auf dem `text` aufbaut. */
  base: string;
  /** Abgeschickte Texte ohne Bestätigung. Sie können trotzdem auf dem Server angekommen sein. */
  unconfirmed: string[];
  /** Bei `conflict` steht die andere Fassung in der Task; gespeichert wird erst nach der Wahl. */
  phase: 'pending' | 'saving' | 'failed' | 'conflict';
  /** Der letzte Versuch ist gescheitert. Bleibt beim Weitertippen stehen. */
  failed: boolean;
}

export const noteDraftKey = (id: string) => ['note-draft', id] as const;

const TYPING_PAUSE_MS = 400;
/** Wer ohne Pause tippt, verliert so höchstens die letzten Sekunden. */
const LONGEST_WAIT_MS = 3000;

/** Mehr eigene Texte nennt die App dem Server nicht, sonst wird die Anfrage unnötig groß. */
const UNCONFIRMED_SENT = 3;

/** Je Task der Zeitgeber bis zum nächsten Speichern und seit wann Text darauf wartet. */
const scheduled = new Map<string, { timer: ReturnType<typeof setTimeout>; since: number }>();
const saving = new Set<string>();
/** Tasks, deren Text sich während des Speicherns geändert hat und gleich danach dran ist. */
const queued = new Set<string>();
/** Tasks, deren Note auf dem Bildschirm steht; dort erscheint die Meldung neben dem Text. */
const onScreen = new Set<string>();

function read(id: string): NoteDraft | undefined {
  return queryClient.getQueryData<NoteDraft | null>(noteDraftKey(id)) ?? undefined;
}

function write(id: string, draft: NoteDraft | null): void {
  queryClient.setQueryData<NoteDraft | null>(noteDraftKey(id), draft);
}

export function showNote(id: string): () => void {
  onScreen.add(id);
  return () => onScreen.delete(id);
}

/** Übernimmt getippten Text und speichert ihn gleich. `before` stand bis dahin im Feld. */
export function changeNote(id: string, text: string, before: string): void {
  const draft = read(id);
  if (draft?.phase === 'conflict') {
    write(id, { ...draft, text });
    return;
  }
  write(id, {
    text,
    base: draft?.base ?? before,
    unconfirmed: draft?.unconfirmed ?? [],
    phase: 'pending',
    failed: draft?.failed ?? false,
  });

  const waiting = scheduled.get(id);
  clearTimeout(waiting?.timer);
  const now = Date.now();
  const since = waiting?.since ?? now;
  const delay = Math.max(0, Math.min(TYPING_PAUSE_MS, since + LONGEST_WAIT_MS - now));
  scheduled.set(id, { since, timer: setTimeout(() => void saveNote(id), delay) });
}

/**
 * Speichert den Text jetzt. `retry` wiederholt auch einen gescheiterten Versuch. `leaving`: Die Seite
 * wird vielleicht geschlossen und kann keine laufende Antwort mehr abwarten. `first`: siehe `saveNoteFirst`.
 */
export async function saveNote(
  id: string,
  {
    retry = false,
    leaving = false,
    first = false,
  }: { retry?: boolean; leaving?: boolean; first?: boolean } = {},
): Promise<void> {
  clearTimeout(scheduled.get(id)?.timer);
  scheduled.delete(id);

  const draft = read(id);
  if (!draft || !(draft.phase === 'pending' || (retry && draft.phase === 'failed'))) return;
  if (saving.has(id) && !leaving && !first) {
    queued.add(id);
    return;
  }

  const { text } = draft;
  // Any earlier attempt may have arrived, and a closing page gets no second try.
  const bases = [draft.base, ...draft.unconfirmed.slice(-UNCONFIRMED_SENT)];
  write(id, { ...draft, phase: 'saving', unconfirmed: [...draft.unconfirmed, text] });
  saving.add(id);
  const result = await saveTaskNote(id, { note: text, bases, leaving });
  saving.delete(id);
  const again = settle(id, text, result);
  if (queued.delete(id) || again) await saveNote(id);
}

/**
 * Reiht den getippten Text sofort ein, vor allem, was danach an dieser Task geschieht. Vor Complete nötig: Eine
 * wiederkehrende Task gibt die Note, die der Server dann kennt, an die nächste weiter (Spec M9, Story 21).
 */
export function saveNoteFirst(id: string): void {
  void saveNote(id, { retry: true, first: true });
}

/** Übernimmt das Ergebnis eines Versuchs. Meldet, ob gleich noch einmal gespeichert werden muss. */
function settle(id: string, text: string, result: NoteResult): boolean {
  const draft = read(id);
  // Signing out has cleared everything.
  if (!draft) return false;

  if (result.kind === 'saved') {
    const unconfirmed = draft.unconfirmed.slice(draft.unconfirmed.lastIndexOf(text) + 1);
    const done = draft.text === text && unconfirmed.length === 0;
    write(id, done ? null : { ...draft, base: text, unconfirmed, failed: false });
    return false;
  }

  if (result.kind === 'conflict') {
    const unconfirmed = draft.unconfirmed.filter((earlier) => earlier !== text);
    if (result.note === draft.base || unconfirmed.includes(result.note)) {
      // An earlier attempt of our own did arrive, only its answer was lost.
      write(id, { ...draft, base: result.note, unconfirmed, phase: 'pending' });
      return true;
    }
    write(id, { ...draft, unconfirmed, phase: 'conflict', failed: false });
  } else {
    const phase = draft.text === text ? 'failed' : draft.phase;
    write(id, { ...draft, phase, failed: true });
  }
  if (!onScreen.has(id)) showToast({ kind: 'notSaved' });
  return false;
}

/** Wahl bei einem Konflikt: Der eigene Text ersetzt die angezeigte andere Fassung. */
export async function keepOwnNote(id: string, other: string): Promise<void> {
  const draft = read(id);
  if (draft?.phase !== 'conflict') return;
  write(id, { ...draft, base: other, unconfirmed: [], phase: 'pending' });
  await saveNote(id);
}

/** Wahl bei einem Konflikt: Die andere Fassung gilt, der eigene Text wird verworfen. */
export function takeOtherNote(id: string): void {
  if (read(id)?.phase === 'conflict') write(id, null);
}
