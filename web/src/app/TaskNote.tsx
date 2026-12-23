import { skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { t } from '@/i18n/en';
import { hasNote, NOTE_MAX_LENGTH } from '@/lib/checklist';
import type { Task } from '@/lib/tasks';

import {
  changeNote,
  keepOwnNote,
  noteDraftKey,
  saveNote,
  showNote,
  takeOtherNote,
  type NoteDraft,
} from './noteDraft';
import { refreshTask } from './taskCommands';

// Keep balanced brackets in paths and IPv6 hosts, but leave surrounding prose outside the link.
function linkTarget(part: string): string {
  let round = 0;
  let square = 0;
  let end = 0;
  for (let i = 0; i < part.length; i++) {
    const char = part.charAt(i);
    if (char === '(') round++;
    if (char === '[') square++;
    if (char === ')') {
      if (!round) continue;
      round--;
    }
    if (char === ']') {
      if (!square) continue;
      square--;
    }
    if (!'.,!?;:'.includes(char)) end = i + 1;
  }
  return part.slice(0, end);
}

export function TaskNote({ task }: { task: Task }): React.JSX.Element {
  // Drafts stay in memory while navigating and share the query cache's session lifetime.
  const { data: draft } = useQuery<NoteDraft | null>({
    queryKey: noteDraftKey(task.id),
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const [editing, setEditing] = useState(false);
  // The controlled field needs synchronous updates, even when cache notifications are batched.
  const [input, setInput] = useState<string | null>(null);
  const [lastDraft, setLastDraft] = useState(draft);
  if (draft !== lastDraft) {
    setLastDraft(draft);
    // Once saved, an open field shows what other devices save until the next keystroke.
    if (!draft) setInput(null);
  }
  const [tooLong, setTooLong] = useState(false);
  const open = useRef<HTMLButtonElement>(null);
  const fieldId = useId();
  const errorId = useId();
  const text = input ?? draft?.text ?? task.note;
  const conflict = draft?.phase === 'conflict';
  const error = tooLong
    ? t.note.tooLong(NOTE_MAX_LENGTH)
    : draft?.failed
      ? t.note.notSaved
      : undefined;

  useEffect(() => {
    const hide = showNote(task.id);
    function saveNow(event: Event): void {
      const leaving = event.type === 'pagehide' || document.visibilityState === 'hidden';
      void saveNote(task.id, { retry: true, leaving });
    }
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', saveNow);
    return () => {
      window.removeEventListener('pagehide', saveNow);
      document.removeEventListener('visibilitychange', saveNow);
      hide();
      void saveNote(task.id);
    };
  }, [task.id]);

  function startEditing(): void {
    setEditing(true);
    refreshTask(task.id);
  }

  function stopEditing(): void {
    setEditing(false);
    setInput(null);
    setTooLong(false);
    void saveNote(task.id, { retry: true });
  }

  if (!editing && !draft?.failed && !conflict && !hasNote({ ...task, note: text })) {
    return (
      <button ref={open} type="button" className="task-note-add" onClick={startEditing}>
        {t.note.add}
      </button>
    );
  }

  return (
    <section className="task-note" aria-label={t.note.label}>
      {editing ? (
        <>
          <label className="task-note-label" htmlFor={fieldId}>
            {t.note.label}
          </label>
          <div className="task-note-editor" data-note={text}>
            <textarea
              id={fieldId}
              rows={1}
              autoFocus
              value={text}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => {
                const next = event.target.value;
                const overLimit = Array.from(next).length > NOTE_MAX_LENGTH;
                setTooLong(overLimit);
                if (overLimit) return;

                setInput(next);
                changeNote(task.id, next, text);
              }}
              onBlur={stopEditing}
            />
          </div>
        </>
      ) : (
        <div className="task-note-preview">
          <button
            ref={open}
            type="button"
            className="task-note-label"
            aria-label={t.note.edit}
            aria-describedby={error ? errorId : undefined}
            onClick={startEditing}
          >
            {t.note.label}
          </button>
          <p>
            {text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
              if (index % 2 === 0) return part;
              const url = linkTarget(part);
              if (!URL.canParse(url)) return part;
              return (
                <span key={index}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {url}
                  </a>
                  {part.slice(url.length)}
                </span>
              );
            })}
          </p>
        </div>
      )}
      {error ? (
        <p id={errorId} className="task-note-error" role="status">
          {error}
        </p>
      ) : null}
      {conflict ? (
        <NoteConflict
          other={task.note}
          onKeep={() => {
            open.current?.focus();
            void keepOwnNote(task.id, task.note);
          }}
          onTakeOther={() => {
            open.current?.focus();
            takeOtherNote(task.id);
          }}
        />
      ) : null}
    </section>
  );
}

/** Die Note wurde woanders geändert, während hier getippt wurde: zeigt beides und lässt wählen. */
function NoteConflict({
  other,
  onKeep,
  onTakeOther,
}: {
  other: string;
  onKeep: () => void;
  onTakeOther: () => void;
}): React.JSX.Element {
  const otherId = useId();
  return (
    <div className="task-note-conflict">
      <p role="alert">{t.note.conflict}</p>
      <h3 id={otherId}>{t.note.otherVersion}</h3>
      {/* Focusable, so that a long version can be scrolled with the keyboard. */}
      <p className="task-note-other" role="group" aria-labelledby={otherId} tabIndex={0}>
        {other.trim() ? other : t.note.otherEmpty}
      </p>
      <div className="task-note-choices">
        <button type="button" className="button button-secondary" onClick={onTakeOther}>
          {t.note.takeOther}
        </button>
        <button type="button" className="button button-secondary" onClick={onKeep}>
          {t.note.keepOwn}
        </button>
      </div>
    </div>
  );
}
