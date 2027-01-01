import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { t } from '@/i18n/en';

interface Editing {
  /** Was umbenannt wird – festgehalten beim Beginn, nie aus der aktuellen Auswahl. */
  id: string;
  original: string;
  text: string;
  failed: boolean;
}

/**
 * Text, der sich an Ort und Stelle umbenennen laesst, ohne Speichern-Knopf (Spec M1, User Stories
 * 11–13): Titel der Task view und Checklist items. Enter oder Klick woanders speichert, Esc
 * verwirft, ein leerer Text wird nicht gespeichert.
 *
 * Wechselt der Eintrag waehrend des Umbenennens – die Komponente zeigt einen anderen oder
 * verschwindet –, wird der Text fuer den Eintrag gespeichert, an dem das Umbenennen begann.
 */
export function EditableText({
  id,
  text,
  label,
  maxLength,
  className,
  containerClassName,
  heading = false,
  onRename,
}: {
  id: string;
  text: string;
  label: string;
  maxLength: number;
  /** Klasse von Knopf und Feld; das Feld bekommt zusaetzlich `<className>-input`. */
  className: string;
  containerClassName: string;
  /** Im Ruhezustand die Hauptueberschrift der Ansicht. */
  heading?: boolean;
  /** Speichert und meldet, ob es geklappt hat. */
  onRename: (id: string, text: string) => Promise<boolean>;
}): React.JSX.Element {
  const client = useQueryClient();
  const draftKey = (entryId: string) => ['rename-draft', className, entryId] as const;
  const { data: draft } = useQuery<Editing | null>({
    queryKey: draftKey(id),
    queryFn: skipToken,
    gcTime: Infinity,
    structuralSharing: false,
  });
  const [local, setEditing] = useState<Editing | null>(null);
  const editing =
    local ??
    (draft && (draft.failed || Array.from(draft.text.trim()).length > maxLength) ? draft : null);
  const tooLong = editing !== null && Array.from(editing.text.trim()).length > maxLength;
  const error = tooLong
    ? t.inputTooLong(maxLength)
    : editing?.failed
      ? t.capture.notSaved
      : undefined;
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

  /** Sends only a changed, valid title. An oversized draft stays editable. */
  function commit(current = editingRef.current, leaving = false): void {
    if (current === null) {
      return;
    }
    const key = draftKey(current.id);
    const title = current.text.trim();
    if (Array.from(title).length > maxLength) {
      if (leaving) {
        client.setQueryData(key, current);
        editingRef.current = null;
        if (mounted.current) setEditing(null);
      }
      return;
    }
    editingRef.current = null;
    if (title === '' || title === current.original) {
      client.setQueryData(key, null);
      if (mounted.current) {
        setEditing(null);
      }
      return;
    }
    if (mounted.current) {
      setEditing(null);
    }
    // Keep the attempt across card switches. A newer edit or sign-out supersedes it.
    const attempt = { ...current, failed: false };
    client.setQueryData(key, attempt);
    void renameRef.current(current.id, title).then((ok) => {
      if (client.getQueryData(key) !== attempt) return;
      client.setQueryData(key, ok ? null : { ...attempt, failed: true });
      if (!ok && mounted.current && editingRef.current === null && idRef.current === current.id) {
        update({ ...current, failed: true });
      }
    });
  }

  const idRef = useRef(id);
  useEffect(() => {
    if (idRef.current !== id) {
      commit(editingRef.current, true);
      idRef.current = id;
    }
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      commit(editingRef.current, true);
    };
    // commit liest nur Refs; die Aufraeumfunktion soll genau beim Verschwinden laufen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(editing);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      client.setQueryData(draftKey(id), null);
      update(null);
    }
  }

  if (editing?.id !== id) {
    const Container = heading ? 'h1' : 'div';
    return (
      <Container className={containerClassName}>
        <button
          type="button"
          className={className}
          aria-label={label}
          onClick={() => {
            client.setQueryData(draftKey(id), null);
            update({ id, original: text, text, failed: false });
          }}
        >
          {text}
        </button>
      </Container>
    );
  }

  return (
    <div className={containerClassName}>
      <input
        className={`${className} ${className}-input`}
        aria-label={label}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={tooLong || undefined}
        autoFocus={local !== null}
        value={editing.text}
        onChange={(event) => update({ ...editing, text: event.target.value })}
        onKeyDown={onKeyDown}
        onBlur={() => commit()}
      />
      {error ? (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
