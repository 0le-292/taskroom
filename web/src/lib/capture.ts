import {
  draftClearIfCurrent,
  draftEdit,
  draftSnapshot,
  LEERER_ENTWURF,
  type DraftState,
} from './draft';
import { TITLE_MAX_LENGTH } from './tasks';

/**
 * Zustand des Erfassens (Capture, GLOSSARY.md), ohne React. Das Feld wird nie gesperrt; waehrend
 * des Speicherns kann der Nutzer weitertippen. Unterschieden wird ueber die Revision des Drafts
 * (draft.ts), nie ueber den Text.
 *
 * Die ID der neuen Task vergibt die App (ADR 0002): Sie bleibt ueber Fehlversuche gleich und wird
 * erst nach einem Erfolg verbraucht. So erzeugt erneutes Senden nach einem Netzfehler nie eine
 * zweite Task.
 */
export interface CaptureState {
  readonly draft: DraftState;
  /** ID fuer die naechste gespeicherte Task. */
  readonly pendingId: string;
  readonly phase: 'editing' | 'saving' | 'failed';
}

/** Was gesendet wird: ID, getrimmter Titel und die Revision des Drafts beim Absenden. */
export interface SubmittedCapture {
  readonly id: string;
  readonly title: string;
  readonly revision: number;
}

export function captureStart(id: string): CaptureState {
  return { draft: LEERER_ENTWURF, pendingId: id, phase: 'editing' };
}

export function captureEdit(state: CaptureState, text: string): CaptureState {
  const draft = draftEdit(state.draft, text);
  return draft === state.draft ? state : { ...state, draft };
}

/** Absenden: nur mit gültigem Titel und wenn kein Speichern läuft. */
export function captureSubmit(state: CaptureState): {
  state: CaptureState;
  submitted: SubmittedCapture | null;
} {
  const snapshot = draftSnapshot(state.draft);
  if (
    state.phase === 'saving' ||
    snapshot.text === '' ||
    Array.from(snapshot.text).length > TITLE_MAX_LENGTH
  ) {
    return { state, submitted: null };
  }
  return {
    state: { ...state, phase: 'saving' },
    submitted: { id: state.pendingId, title: snapshot.text, revision: snapshot.revision },
  };
}

/**
 * Gespeichert. Die ID ist verbraucht. Steht im Feld noch genau der gesendete Draft, wird es
 * geleert und das Erfassen schliesst; hat der Nutzer weitergetippt, bleibt sein neuer Text.
 */
export function captureSucceeded(
  state: CaptureState,
  submitted: SubmittedCapture,
  nextId: string,
): { state: CaptureState; close: boolean } {
  const draft = draftClearIfCurrent(state.draft, {
    revision: submitted.revision,
    text: submitted.title,
  });
  return {
    state: { draft, pendingId: nextId, phase: 'editing' },
    close: draft !== state.draft,
  };
}

/** Nicht gespeichert: Text und ID bleiben fuer das erneute Senden. */
export function captureFailed(state: CaptureState): CaptureState {
  return { ...state, phase: 'failed' };
}
