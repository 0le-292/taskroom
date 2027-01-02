import { skipToken, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { createCard } from '@/lib/boardRecords';
import { addTaskChoicesOf, type Board, type BoardData, type Column } from '@/lib/boards';
import { matrixChoicesOf, type MatrixData } from '@/lib/matrix';
import { createMatrixCard } from '@/lib/matrixRecords';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH, type Task } from '@/lib/tasks';

import { useBlockerContext } from './blockerContext';
import { asOwnChange } from './ownChanges';
import { refreshCards, saveCards, saveMatrixCards } from './cardCommands';
import { withProjectProgressChange } from './projectProgressCommands';
import { queryClient } from './queryClient';
import { captureNewTask, inOrder, renameTask } from './taskCommands';

interface Attempt {
  id: string;
  task: string;
  kind: 'new' | 'captured' | 'existing';
  /** The last submitted title, and whether the user corrected it since the Task may have been saved. */
  title: string;
  corrected?: boolean;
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
  data: BoardData | MatrixData;
  column: Pick<Column, 'id'>;
  phone: boolean;
}) {
  const matrix = 'matrices' in data;
  const key = matrix ? ['matrix-draft', board.id, column.id] : ['board-draft', column.id];
  const { data: draft } = useQuery<Draft>({ queryKey: key, queryFn: skipToken, gcTime: Infinity });
  const [open, setOpen] = useState(!phone && !!draft?.text);
  const [input, setInput] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const { tasks } = useBlockerContext();
  const text = input ?? draft?.text ?? '';
  const title = text.trim();
  const tooLong = Array.from(title).length > TITLE_MAX_LENGTH;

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
          title: choice.title,
        }
      : (retry ?? { id: newTaskId(), task: newTaskId(), kind: 'new', title });
    if (attempt.kind !== 'existing') {
      if (!title || tooLong) return;
      attempt = {
        ...attempt,
        title,
        corrected: attempt.corrected === true || attempt.title !== title,
      };
    }
    field.current?.focus();
    save({ text, attempt, saving: true });
    try {
      // One change for the progress: Otherwise its read would start between the two writes and be
      // cancelled right away. WebKit's test browser loses its connection over that (#142).
      await withProjectProgressChange(async () => {
        // The Task and Card are separate writes. A retry renames a saved Task only if the user corrected
        // the title here, never just because another device did.
        if (attempt.kind !== 'existing') {
          const saved =
            attempt.kind === 'captured' || tasks.some((task) => task.id === attempt.task);
          if (!saved) await captureNewTask(attempt.task, title, board.project);
          else if (attempt.corrected && !(await renameTask(attempt.task, title))) {
            throw new Error('Title not saved');
          }
          attempt = { ...attempt, kind: 'captured', corrected: false };
        }
        await asOwnChange(attempt.task, 'other', () =>
          inOrder(attempt.task, async () =>
            matrix
              ? saveMatrixCards(board.id, () =>
                  createMatrixCard(attempt.id, attempt.task, board.id, column.id),
                )
              : saveCards(board.id, () => createCard(attempt.id, attempt.task, column.id)),
          ),
        );
      });
      save({ text: '' });
      setInput('');
      if (attempt.kind === 'existing') setOpen(false);
    } catch {
      save({ text, attempt });
    } finally {
      void refreshCards(matrix);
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
  const choices = matrix
    ? matrixChoicesOf(data, tasks, board.id, text)
    : addTaskChoicesOf(data, tasks, board.id, text);
  const offerNew = title && !tooLong && !draft?.attempt;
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
        aria-invalid={tooLong || undefined}
        aria-describedby={tooLong ? errorId : undefined}
        placeholder={t.boards.newOrExisting}
        aria-label={t.boards.newOrExisting}
        readOnly={draft?.saving}
        value={text}
        onChange={(event) => {
          const value = event.target.value;
          setInput(value);
          // The Task may be saved already: correcting its title must not create a second one.
          // Only an emptied field starts a new entry.
          const retry = draft?.attempt;
          save(
            retry && retry.kind !== 'existing' && value.trim()
              ? { text: value, attempt: retry }
              : { text: value },
          );
        }}
      />
      {tooLong ? (
        <p id={errorId} className="move-note" role="alert">
          {t.inputTooLong(TITLE_MAX_LENGTH)}
        </p>
      ) : failed ? (
        <p className="move-note" role="alert">
          {t.toast.notSaved}
        </p>
      ) : null}
      {failed && !tooLong ? (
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
