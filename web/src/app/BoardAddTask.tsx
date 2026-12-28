import { skipToken, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { createCard } from '@/lib/boardRecords';
import { addTaskChoicesOf, type Board, type BoardData, type Column } from '@/lib/boards';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH, type Task } from '@/lib/tasks';
import { useBlockerContext } from './blockerContext';
import { asOwnChange } from './ownChanges';
import { refreshCards, saveCards } from './cardCommands';
import { queryClient } from './queryClient';
import { captureNewTask } from './taskCommands';

interface Attempt {
  id: string;
  task: string;
  existing: boolean;
}
interface Draft {
  text: string;
  attempt?: Attempt;
  saving?: boolean;
}

export function BoardAddTask({
  board,
  data,
  column,
}: {
  board: Board;
  data: BoardData;
  column: Column;
}) {
  const key = ['board-draft', column.id];
  const { data: draft } = useQuery<Draft>({ queryKey: key, queryFn: skipToken, gcTime: Infinity });
  const [open, setOpen] = useState(!!draft?.text);
  const [input, setInput] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const { tasks } = useBlockerContext();
  const text = input ?? draft?.text ?? '';

  const failed = draft?.attempt && !draft.saving;
  const save = (value: Draft) => queryClient.setQueryData<Draft>(key, value);
  async function submit(choice?: Task) {
    const previous = queryClient.getQueryData<Draft>(key);
    if (previous?.saving) return;
    const retry = previous?.attempt;
    const attempt =
      retry && (!choice || choice.id === retry.task)
        ? retry
        : { id: newTaskId(), task: choice?.id ?? newTaskId(), existing: !!choice };
    if (!attempt.existing && !text.trim()) return;
    field.current?.focus();
    save({ text, attempt, saving: true });
    try {
      if (!attempt.existing) await captureNewTask(attempt.task, text.trim(), board.project);
      await asOwnChange(attempt.task, 'other', () =>
        saveCards(board.id, () => createCard(attempt.id, attempt.task, column.id)),
      );
      save({ text: '' });
      setInput('');
      if (attempt.existing) setOpen(false);
    } catch {
      save({ text, attempt });
    } finally {
      void refreshCards();
    }
  }
  if (!open && !draft?.attempt)
    return (
      <button type="button" className="button button-quiet board-add" onClick={() => setOpen(true)}>
        <Icon name="plus" />
        {t.projects.addTask}
      </button>
    );
  const choices = addTaskChoicesOf(data, tasks, board.id, text);
  return (
    <form
      className="board-add-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !draft?.saving) {
          event.stopPropagation();
          save({ text: '' });
          setInput('');
          setOpen(false);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !text && !draft?.attempt)
          setOpen(false);
      }}
    >
      <input
        className="input"
        ref={field}
        autoFocus
        autoComplete="off"
        maxLength={TITLE_MAX_LENGTH}
        placeholder={t.boards.newOrExisting}
        aria-label={t.boards.newOrExisting}
        readOnly={draft?.saving}
        value={text}
        onChange={(event) => {
          const value = event.target.value;
          setInput(value);
          // A corrected title after a lost reply must still address the same Task.
          const retry = draft?.attempt;
          save(
            retry && !retry.existing && value.trim()
              ? { text: value, attempt: retry }
              : { text: value },
          );
        }}
      />
      {failed ? (
        <p className="move-note" role="alert">
          {t.toast.notSaved}
        </p>
      ) : null}
      {choices.length > 0 ? (
        <ul className="board-choices">
          {choices.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className="menu-item"
                disabled={draft?.saving}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void submit(task)}
              >
                <Icon name="circle" />
                <span>{task.title}</span>
                {!task.project ? <small>{t.boards.noProject}</small> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
