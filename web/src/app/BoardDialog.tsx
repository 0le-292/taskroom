import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { DialogShell } from '@/components/DialogShell';
import { t } from '@/i18n/en';
import {
  boardDataQuery,
  createBoard,
  createColumn,
  deleteBoardRecord,
  renameBoard,
  updateColumn,
} from '@/lib/boardRecords';
import { BOARD_NAME_MAX_LENGTH, type Board, type Column } from '@/lib/boards';
import { newTaskId } from '@/lib/taskActions';

export type BoardEdit =
  | { type: 'newBoard'; project: string }
  | { type: 'renameBoard' | 'deleteBoard'; board: Board }
  | { type: 'newColumn'; board: Board }
  | { type: 'renameColumn'; column: Column };

export function BoardDialog({
  edit,
  onClose,
  onSaved,
}: {
  edit: BoardEdit;
  onClose: () => void;
  onSaved: (boardId: string | undefined) => void;
}): React.JSX.Element {
  const titleId = useId();
  const lengthId = useId();
  const [name, setName] = useState(() => {
    if (edit.type === 'renameBoard') return edit.board.name;
    if (edit.type === 'renameColumn') return edit.column.name;
    return '';
  });
  const creation = useRef<{ id: string; firstName: string }>(null);
  const deleting = edit.type === 'deleteBoard';
  const title = deleting ? t.boards.deleteBoardTitle(edit.board.name) : t.boards[edit.type];
  const column = edit.type === 'newColumn' || edit.type === 'renameColumn';
  const trimmed = name.trim();
  const tooLong = [...trimmed].length > BOARD_NAME_MAX_LENGTH;
  const invalid = !deleting && (!trimmed || tooLong);
  const client = useQueryClient();

  const save = useMutation({
    mutationFn: async () => {
      switch (edit.type) {
        case 'newBoard': {
          const attempt = (creation.current ??= { id: newTaskId(), firstName: trimmed });
          const { board } = await createBoard(
            attempt.id,
            edit.project,
            trimmed,
            t.boards.defaultColumns,
          );
          if (trimmed !== attempt.firstName && board.name !== trimmed) {
            await renameBoard(board.id, trimmed);
          }
          return board.id;
        }
        case 'newColumn': {
          const attempt = (creation.current ??= { id: newTaskId(), firstName: trimmed });
          const saved = await createColumn(attempt.id, edit.board.id, trimmed);
          if (trimmed !== attempt.firstName && saved.name !== trimmed) {
            await updateColumn(saved.id, { name: trimmed });
          }
          break;
        }
        case 'renameBoard':
          await renameBoard(edit.board.id, trimmed);
          break;
        case 'renameColumn':
          await updateColumn(edit.column.id, { name: trimmed });
          break;
        case 'deleteBoard':
          await deleteBoardRecord('board', edit.board.id);
          break;
      }
    },
    onSuccess: async (createdBoard) => {
      await client.invalidateQueries({ queryKey: boardDataQuery.queryKey });
      onSaved(createdBoard);
    },
  });

  return (
    <DialogShell
      title={title}
      titleId={titleId}
      testid="board-dialog"
      onClose={() => {
        if (!save.isPending) onClose();
      }}
    >
      <form
        className="project-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {deleting ? (
          <p>{t.boards.deleteBoardPrompt}</p>
        ) : (
          <label className="field">
            <span className="field-label">{column ? t.boards.columnName : t.boards.boardName}</span>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={tooLong || undefined}
              aria-describedby={tooLong ? lengthId : undefined}
              autoComplete="off"
              autoFocus
              readOnly={save.isPending}
            />
            {tooLong ? (
              <span className="field-error" id={lengthId}>
                {t.projects.nameTooLong(BOARD_NAME_MAX_LENGTH)}
              </span>
            ) : null}
          </label>
        )}
        {save.isError ? (
          <p className="field-error" role="alert">
            {t.toast.notSaved}
          </p>
        ) : null}
        <div className="project-form-actions">
          <button type="button" className="button" disabled={save.isPending} onClick={onClose}>
            {t.projects.cancel}
          </button>
          <button
            type="submit"
            className={`button ${deleting ? 'project-danger' : 'project-secondary'}`}
            disabled={save.isPending || invalid}
          >
            {deleting ? t.task.delete : t.projects.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
