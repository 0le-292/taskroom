import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { t } from '@/i18n/en';
import { TITLE_MAX_LENGTH, type Task } from '@/lib/tasks';

interface Editing {
  /** Die Task, die umbenannt wird – festgehalten beim Beginn, nie aus der aktuellen Auswahl. */
  taskId: string;
  original: string;
  text: string;
  failed: boolean;
}

/**
 * Titel der Task view, umbenennbar ohne Speichern-Knopf (Spec M1, User Stories 11–13). Enter oder
 * Klick woanders speichert, Esc verwirft, ein leerer Titel wird nicht gespeichert.
 *
 * Wechselt die Auswahl waehrend des Umbenennens – die Komponente zeigt eine andere Task oder
 * verschwindet –, wird der Text fuer die Task gespeichert, an der das Umbenennen begann.
 */
export function TaskTitle({
  task,
  onRename,
}: {
  task: Task;
  /** Speichert und meldet, ob es geklappt hat. */
  onRename: (id: string, title: string) => Promise<boolean>;
}): React.JSX.Element {
  const [editing, setEditing] = useState<Editing | null>(null);
  // Fuer Abschluss beim Auswahlwechsel und beim Verschwinden: der Stand ohne Renderrunde.
  const editingRef = useRef<Editing | null>(null);
  const renameRef = useRef(onRename);
  const mounted = useRef(true);
  const errorId = useId();

  useEffect(() => {
    renameRef.current = onRename;
  }, [onRename]);

  function update(next: Editing | null): void {
    editingRef.current = next;
    setEditing(next);
  }

  /** Schliesst das Umbenennen ab; sendet nur einen geaenderten, nicht leeren Titel. */
  function commit(): void {
    const current = editingRef.current;
    if (current === null) {
      return;
    }
    editingRef.current = null;
    const title = current.text.trim();
    if (title === '' || title === current.original) {
      if (mounted.current) {
        setEditing(null);
      }
      return;
    }
    if (mounted.current) {
      setEditing(null);
    }
    void renameRef.current(current.taskId, title).then((ok) => {
      // Gescheitert und noch dieselbe Task zu sehen: der Text bleibt im Feld (ADR 0002).
      if (
        !ok &&
        mounted.current &&
        editingRef.current === null &&
        taskIdRef.current === current.taskId
      ) {
        update({ ...current, failed: true });
      }
    });
  }

  const taskIdRef = useRef(task.id);
  useEffect(() => {
    if (taskIdRef.current !== task.id) {
      commit();
      taskIdRef.current = task.id;
    }
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      commit();
    };
    // commit liest nur Refs; die Aufraeumfunktion soll genau beim Verschwinden laufen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      update(null);
    }
  }

  if (editing?.taskId !== task.id) {
    return (
      <h1 className="task-title-heading">
        <button
          type="button"
          className="task-title"
          aria-label={t.task.rename}
          onClick={() =>
            update({ taskId: task.id, original: task.title, text: task.title, failed: false })
          }
        >
          {task.title}
        </button>
      </h1>
    );
  }

  return (
    <div className="task-title-heading">
      <input
        className="task-title task-title-input"
        aria-label={t.task.rename}
        aria-describedby={editing.failed ? errorId : undefined}
        maxLength={TITLE_MAX_LENGTH}
        autoFocus
        value={editing.text}
        onChange={(event) => update({ ...editing, text: event.target.value })}
        onKeyDown={onKeyDown}
        onBlur={commit}
      />
      {editing.failed ? (
        <p id={errorId} className="field-error" role="alert">
          {t.capture.notSaved}
        </p>
      ) : null}
    </div>
  );
}
