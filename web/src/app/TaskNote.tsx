import { skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { t } from '@/i18n/en';
import { hasNote, NOTE_MAX_LENGTH } from '@/lib/checklist';
import type { Task } from '@/lib/tasks';

import { queryClient } from './queryClient';
import { saveTaskNote } from './taskCommands';
import { showToast } from './toast';

interface NoteDraft {
  text: string;
  phase: 'pending' | 'saving' | 'failed';
  failed: boolean;
}

const draftKey = (id: string) => ['note-draft', id] as const;
const SAVE_DELAY_MS = 400;

/** Tasks whose note is on screen; there the note shows its own message. */
const shown = new Set<string>();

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

async function saveDraft(id: string, retry = false): Promise<void> {
  const key = draftKey(id);
  const draft = queryClient.getQueryData<NoteDraft | null>(key);
  if (!draft || (draft.phase !== 'pending' && !(retry && draft.phase === 'failed'))) return;

  const submitted = queryClient.setQueryData<NoteDraft | null>(key, () => ({
    ...draft,
    phase: 'saving',
  }));
  const saved = await saveTaskNote(id, draft.text);
  // A later edit owns the field, even when its text matches an earlier submission.
  queryClient.setQueryData<NoteDraft | null>(key, (current) =>
    current === submitted ? (saved ? null : { ...draft, phase: 'failed', failed: true }) : current,
  );
  if (!saved && !shown.has(id)) showToast({ kind: 'notSaved' });
}

export function TaskNote({ task }: { task: Task }): React.JSX.Element {
  // Drafts stay in memory while navigating and share the query cache's session lifetime.
  const { data: draft } = useQuery<NoteDraft | null>({
    queryKey: draftKey(task.id),
    queryFn: skipToken,
    gcTime: Infinity,
  });
  // The controlled field needs synchronous updates, even when cache notifications are batched.
  const [input, setInput] = useState<string | null>(null);
  const [tooLong, setTooLong] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fieldId = useId();
  const errorId = useId();
  const text = input ?? draft?.text ?? task.note;
  const error = tooLong ? t.note.tooLong : draft?.failed ? t.note.notSaved : undefined;

  useEffect(() => {
    shown.add(task.id);
    return () => {
      shown.delete(task.id);
      clearTimeout(timer.current);
      void saveDraft(task.id);
    };
  }, [task.id]);

  function stopEditing(): void {
    setInput(null);
    setTooLong(false);
    clearTimeout(timer.current);
    void saveDraft(task.id, true);
  }

  if (input === null && !draft?.failed && !hasNote({ ...task, note: text })) {
    return (
      <button type="button" className="task-note-add" onClick={() => setInput(text)}>
        {t.note.add}
      </button>
    );
  }

  return (
    <section className="task-note" aria-label={t.note.label}>
      {input !== null ? (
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
                queryClient.setQueryData<NoteDraft | null>(draftKey(task.id), (current) => ({
                  text: next,
                  phase: 'pending',
                  failed: current?.failed ?? false,
                }));
                clearTimeout(timer.current);
                timer.current = setTimeout(() => void saveDraft(task.id), SAVE_DELAY_MS);
              }}
              onBlur={stopEditing}
            />
          </div>
        </>
      ) : (
        <div className="task-note-preview">
          <button
            type="button"
            className="task-note-label"
            aria-label={t.note.edit}
            aria-describedby={error ? errorId : undefined}
            onClick={() => setInput(text)}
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
    </section>
  );
}
