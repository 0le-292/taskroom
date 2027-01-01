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

import { captureDrafts, keepDraft, dropDraft } from './captureDrafts';
import { captureNewTask } from './taskCommands';
import { showToast } from './toast';

/**
 * Erfassen (Spec M1, User Stories 5–9): genau ein Feld. Enter speichert und schliesst, Esc
 * schliesst ohne zu speichern. Bei einem Netzfehler bleibt der Titel stehen; das Feld wird nie
 * gesperrt (capture.ts). Wurde das Fenster inzwischen geschlossen, sagt es eine Meldung, und der Titel
 * steht beim naechsten Oeffnen wieder da.
 */
export function CaptureDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [state, setState] = useState<CaptureState>(
    () => captureDrafts()[0] ?? captureStart(newTaskId()),
  );
  // Der jeweils aktuelle Stand fuer den Abschluss der laufenden Anfrage.
  const stateRef = useRef(state);
  const formRef = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const errorId = useId();
  const keepEdits = useRef(false);
  const title = state.draft.text.trim();
  const tooLong = Array.from(title).length > TITLE_MAX_LENGTH;
  const error = tooLong
    ? t.inputTooLong(TITLE_MAX_LENGTH)
    : state.phase === 'failed'
      ? t.capture.notSaved
      : undefined;
  useEffect(() => {
    dropDraft(state);
  }, [state]);

  function dismiss(): void {
    keepEdits.current = true;
    if (stateRef.current.phase !== 'saving') keepDraft(stateRef.current);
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
        keepDraft(failed);
        showToast({ kind: 'notSaved' });
      }
      return;
    }
    // A previous save must never dismiss a newly opened capture dialog.
    const result = captureSucceeded(stateRef.current, submitted, newTaskId());
    if (!formRef.current) {
      if (keepEdits.current && !result.close) keepDraft(result.state);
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
      preventSwipe={state.phase === 'saving'}
      onClose={dismiss}
    >
      <form ref={formRef} className="dialog-form" onSubmit={(event) => void onSubmit(event)}>
        <input
          className="input"
          aria-invalid={!!error || undefined}
          aria-label={t.capture.field}
          aria-describedby={error ? errorId : undefined}
          placeholder={t.capture.placeholder}
          enterKeyHint="done"
          autoComplete="off"
          autoFocus
          value={state.draft.text}
          onChange={(event) => set(captureEdit(stateRef.current, event.target.value))}
        />
        {error ? (
          <p id={errorId} className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            {t.capture.cancel}
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={state.phase === 'saving' || !title || tooLong}
          >
            {t.capture.submit}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
