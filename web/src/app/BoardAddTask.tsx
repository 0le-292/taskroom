import { skipToken, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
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
  kind: 'new' | 'captured' | 'existing';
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
  phone,
}: {
  board: Board;
  data: BoardData;
  column: Column;
  phone: boolean;
}) {
  const key = ['board-draft', column.id];
  const { data: draft } = useQuery<Draft>({ queryKey: key, queryFn: skipToken, gcTime: Infinity });
  const [open, setOpen] = useState(!phone && !!draft?.text);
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
    let attempt: Attempt = choice
      ? {
          id: retry?.task === choice.id ? retry.id : newTaskId(),
          task: choice.id,
          kind: 'existing',
        }
      : (retry ?? { id: newTaskId(), task: newTaskId(), kind: 'new' });
    if (attempt.kind !== 'existing' && !text.trim()) return;
    field.current?.focus();
    save({ text, attempt, saving: true });
    try {
      // The Task and Card are separate writes. A retry must never rename a saved Task.
      if (attempt.kind === 'new') {
        if (!tasks.some((task) => task.id === attempt.task)) {
          await captureNewTask(attempt.task, text.trim(), board.project);
        }
        attempt = { ...attempt, kind: 'captured' };
      }
      await asOwnChange(attempt.task, 'other', () =>
        saveCards(board.id, () => createCard(attempt.id, attempt.task, column.id)),
      );
      save({ text: '' });
      setInput('');
      if (attempt.kind === 'existing') setOpen(false);
    } catch {
      save({ text, attempt });
    } finally {
      void refreshCards();
    }
  }
  const trigger = (
    <button
      type="button"
      className="button button-quiet board-add"
      aria-haspopup={phone ? 'dialog' : undefined}
      onClick={() => setOpen(true)}
    >
      <Icon name="plus" />
      {t.projects.addTask}
    </button>
  );
  if (!open && (phone || !draft?.attempt)) return phone ? <>{trigger}</> : trigger;
  const choices = addTaskChoicesOf(data, tasks, board.id, text);
  const title = text.trim();
  const offerNew = title && !draft?.attempt;
  const form = (
    <form
      className="board-add-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (!phone && event.key === 'Escape' && !draft?.saving) {
          event.stopPropagation();
          save({ text: '' });
          setInput('');
          setOpen(false);
        }
      }}
      onBlur={(event) => {
        if (
          !phone &&
          !event.currentTarget.contains(event.relatedTarget) &&
          !text &&
          !draft?.attempt
        )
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
          // Keep the ID only while the Task itself may still need to be created.
          const retry = draft?.attempt;
          save(
            retry?.kind === 'new' && value.trim() && !tasks.some((task) => task.id === retry.task)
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
      {phone && failed ? (
        <button type="submit" className="button button-quiet">
          {t.inbox.retry}
        </button>
      ) : null}
      {offerNew || choices.length > 0 ? (
        <ul className="board-choices">
          {offerNew ? (
            <li>
              <button
                type="submit"
                className="menu-item"
                disabled={draft?.saving}
                onMouseDown={(event) => event.preventDefault()}
              >
                <Icon name="plus" />
                <span>{title}</span>
                <small>{t.boards.newTask}</small>
              </button>
            </li>
          ) : null}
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
  return phone ? (
    <>
      {trigger}
      <ActionSheet
        title={t.projects.addTask}
        onClose={() => setOpen(false)}
        preventDismiss={!!draft?.saving}
        fitVisualViewport
      >
        {form}
      </ActionSheet>
    </>
  ) : (
    form
  );
}
