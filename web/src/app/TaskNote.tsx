import { skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { t } from '@/i18n/en';
import { hasNote } from '@/lib/checklist';
import type { Task } from '@/lib/tasks';

import { queryClient } from './queryClient';
import { saveTaskNote } from './taskCommands';

interface NoteDraft {
  text: string;
  phase: 'pending' | 'saving' | 'failed';
  failed: boolean;
}

const draftKey = (id: string) => ['note-draft', id] as const;
const SAVE_DELAY_MS = 400;
const NOTE_MAX_LENGTH = 20_000;

async function saveDraft(id: string): Promise<void> {
  const key = draftKey(id);
  const draft = queryClient.getQueryData<NoteDraft | null>(key);
  if (draft?.phase !== 'pending') return;

  const submitted = queryClient.setQueryData<NoteDraft | null>(key, () => ({
    ...draft,
    phase: 'saving',
  }));
  const saved = await saveTaskNote(id, draft.text);
  // A later edit owns the field, even when its text matches an earlier submission.
  queryClient.setQueryData<NoteDraft | null>(key, (current) =>
    current === submitted ? (saved ? null : { ...draft, phase: 'failed', failed: true }) : current,
  );
}

export function TaskNote({ task }: { task: Task }): React.JSX.Element {
  // Drafts stay in memory while navigating and share the query cache's session lifetime.
  const { data: draft } = useQuery<NoteDraft | null>({
    queryKey: draftKey(task.id),
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fieldId = useId();
  const errorId = useId();
  const text = draft?.text ?? task.note;

  useEffect(() => {
    return () => {
      clearTimeout(timer.current);
      void saveDraft(task.id);
    };
  }, [task.id]);

  function stopEditing(): void {
    setEditing(false);
    clearTimeout(timer.current);
    void saveDraft(task.id);
  }

  if (!editing && !draft?.failed && !hasNote({ ...task, note: text })) {
    return (
      <button type="button" className="task-note-add" onClick={() => setEditing(true)}>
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
              aria-describedby={draft?.failed ? errorId : undefined}
              onChange={(event) => {
                const next = Array.from(event.target.value).slice(0, NOTE_MAX_LENGTH).join('');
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
            aria-describedby={draft?.failed ? errorId : undefined}
            onClick={() => setEditing(true)}
          >
            {t.note.label}
          </button>
          <p>
            {text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
              if (index % 2 === 0) return part;
              const url = part.replace(/[.,!?;:)\]]+$/, '');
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
      {draft?.failed ? (
        <p id={errorId} className="task-note-error" role="status">
          {t.note.notSaved}
        </p>
      ) : null}
    </section>
  );
}
