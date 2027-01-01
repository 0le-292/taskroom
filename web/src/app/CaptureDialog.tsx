import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { DialogShell } from '@/components/DialogShell';
import { t } from '@/i18n/en';
import {
  captureEdit,
  captureFailed,
  captureStart,
  captureSubmit,
  captureSucceeded,
  type CaptureState,
} from '@/lib/capture';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH } from '@/lib/tasks';

import { captureNewTask } from './taskCommands';
import { showToast } from './toast';

let waiting: readonly CaptureState[] = [];
const keep = (state: CaptureState) => {
  if (state.draft.text.trim()) waiting = [...waiting, state];
};
export const isTitleWaiting = () => waiting.length > 0;

/**
 * Erfassen (Spec M1, User Stories 5–9): genau ein Feld. Enter speichert und schliesst, Esc
 * schliesst ohne zu speichern. Bei einem Netzfehler bleibt der Titel stehen; das Feld wird nie
 * gesperrt (capture.ts). Wurde das Fenster inzwischen geschlossen, sagt es eine Meldung, und der Titel
 * steht beim naechsten Oeffnen wieder da.
 */
export function CaptureDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [state, setState] = useState<CaptureState>(() => waiting[0] ?? captureStart(newTaskId()));
  // Der jeweils aktuelle Stand fuer den Abschluss der laufenden Anfrage.
  const stateRef = useRef(state);
  const formRef = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const errorId = useId();
  const [first] = useState(state);
  useEffect(() => {
    waiting = waiting.filter((item) => item !== first);
  }, [first]);

  function leave(): void {
    if (stateRef.current.phase !== 'saving') keep(stateRef.current);
    onClose();
  }

  function set(next: CaptureState): void {
    stateRef.current = next;
    setState(next);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const { state: saving, submitted } = captureSubmit(stateRef.current);
    if (submitted === null) {
      return;
    }
    set(saving);
    try {
      await captureNewTask(submitted.id, submitted.title);
    } catch {
      const failed = captureFailed(stateRef.current);
      if (formRef.current) {
        set(failed);
      } else {
        keep(failed);
        showToast({ kind: 'notSaved' });
      }
      return;
    }
    // A previous save must never dismiss a newly opened capture dialog.
    const result = captureSucceeded(stateRef.current, submitted, newTaskId());
    if (!formRef.current) {
      keep(result.state);
      return;
    }
    set(result.state);
    if (result.close) {
      onClose();
    }
  }

  return (
    <DialogShell
      title={t.capture.title}
      titleId={titleId}
      testid="capture"
      scrimClassName="form-scrim"
      fitVisualViewport
      onClose={leave}
    >
      <form ref={formRef} className="dialog-form" onSubmit={(event) => void onSubmit(event)}>
        <input
          className="input"
          aria-invalid={state.phase === 'failed' || undefined}
          aria-label={t.capture.field}
          aria-describedby={state.phase === 'failed' ? errorId : undefined}
          placeholder={t.capture.placeholder}
          maxLength={TITLE_MAX_LENGTH}
          enterKeyHint="done"
          autoComplete="off"
          autoFocus
          value={state.draft.text}
          onChange={(event) => set(captureEdit(stateRef.current, event.target.value))}
        />
        {state.phase === 'failed' ? (
          <p id={errorId} className="field-error" role="alert">
            {t.capture.notSaved}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            {t.capture.cancel}
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={state.phase === 'saving' || !state.draft.text.trim()}
          >
            {t.capture.submit}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
