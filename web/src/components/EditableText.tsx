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
    void renameRef.current(current.id, title).then((ok) => {
      // Gescheitert und noch dieselbe Task zu sehen: der Text bleibt im Feld (ADR 0002).
      if (!ok && mounted.current && editingRef.current === null && idRef.current === current.id) {
        update({ ...current, failed: true });
      }
    });
  }

  const idRef = useRef(id);
  useEffect(() => {
    if (idRef.current !== id) {
      commit();
      idRef.current = id;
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

  if (editing?.id !== id) {
    const Container = heading ? 'h1' : 'div';
    return (
      <Container className={containerClassName}>
        <button
          type="button"
          className={className}
          aria-label={label}
          onClick={() => update({ id, original: text, text, failed: false })}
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
        aria-describedby={editing.failed ? errorId : undefined}
        maxLength={maxLength}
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
