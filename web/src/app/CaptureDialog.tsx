import { useId, useRef, useState, type FormEvent } from 'react';

import { DialogShell } from '@/components/DialogShell';
import { Icon } from '@/components/Icon';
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

/**
 * Erfassen (Spec M1, User Stories 5–9): genau ein Feld. Enter speichert und schliesst, Esc
 * schliesst ohne zu speichern. Bei einem Netzfehler bleibt der Titel stehen; das Feld wird nie
 * gesperrt (capture.ts).
 */
export function CaptureDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const titleId = useId();
  return (
    <DialogShell title={t.capture.title} titleId={titleId} testid="capture" onClose={onClose}>
      <CaptureForm onClose={onClose} />
    </DialogShell>
  );
}

export function CaptureForm({
  project,
  onClose,
}: {
  project?: string;
  onClose?: () => void;
}): React.JSX.Element {
  const inline = project !== undefined;
  const field = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<CaptureState>(() => captureStart(newTaskId()));
  // Der jeweils aktuelle Stand fuer den Abschluss der laufenden Anfrage.
  const stateRef = useRef(state);
  const errorId = useId();

  function set(next: CaptureState): void {
    stateRef.current = next;
    setState(next);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inline) field.current?.focus();
    const { state: saving, submitted } = captureSubmit(stateRef.current);
    if (submitted === null) {
      return;
    }
    set(saving);
    try {
      await captureNewTask(submitted.id, submitted.title, project);
    } catch {
      set(captureFailed(stateRef.current));
      return;
    }
    const result = captureSucceeded(stateRef.current, submitted, newTaskId());
    set(result.state);
    if (result.close) {
      onClose?.();
    }
  }

  return (
    <form
      className={inline ? 'checklist-add' : 'capture-form'}
      onSubmit={(event) => void onSubmit(event)}
    >
      <div className={inline ? 'checklist-add-field' : 'capture-form'}>
        <input
          ref={field}
          className="input capture-input"
          aria-label={inline ? t.projects.addTask : t.capture.field}
          aria-describedby={state.phase === 'failed' ? errorId : undefined}
          placeholder={inline ? t.projects.addTask : t.capture.placeholder}
          maxLength={TITLE_MAX_LENGTH}
          enterKeyHint={inline ? 'enter' : 'done'}
          autoComplete="off"
          autoFocus={!inline}
          value={state.draft.text}
          onChange={(event) => set(captureEdit(stateRef.current, event.target.value))}
        />
        {inline ? (
          <button
            type="submit"
            className="button button-secondary"
            aria-label={t.projects.addTask}
            disabled={!state.draft.text.trim() || state.phase === 'saving'}
          >
            <Icon name="plus" />
          </button>
        ) : null}
      </div>
      {state.phase === 'failed' ? (
        <p id={errorId} className="field-error" role="alert">
          {t.capture.notSaved}
        </p>
      ) : null}
    </form>
  );
}
