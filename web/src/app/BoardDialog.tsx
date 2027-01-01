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

import {
  createMatrix,
  renameMatrix,
  deleteMatrix,
  restoreMatrix,
  matrixDataQuery,
} from '@/lib/matrixRecords';
import { showToast } from './toast';

export type BoardEdit =
  | { type: 'newMatrix'; project: string }
  | { type: 'renameMatrix' | 'deleteMatrix'; board: Board }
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
  /** `created`: ID of the new Board or Column. */
  onSaved: (created: string | undefined) => void;
}): React.JSX.Element {
  const titleId = useId();
  const lengthId = useId();
  const [name, setName] = useState(() => {
    if (edit.type === 'newMatrix') return t.boards.matrix;
    if (edit.type === 'renameBoard' || edit.type === 'renameMatrix') return edit.board.name;
    if (edit.type === 'renameColumn') return edit.column.name;
    return '';
  });
  const creation = useRef<{ id: string; name: string; changed: boolean }>(null);
  const matrix =
    edit.type === 'newMatrix' || edit.type === 'renameMatrix' || edit.type === 'deleteMatrix';
  const deleting = edit.type === 'deleteBoard' || edit.type === 'deleteMatrix';
  const title = deleting
    ? matrix
      ? t.boards.deleteMatrixTitle(edit.board.name)
      : t.boards.deleteBoardTitle(edit.board.name)
    : t.boards[edit.type];
  const column = edit.type === 'newColumn' || edit.type === 'renameColumn';
  const trimmed = name.trim();
  const tooLong = [...trimmed].length > BOARD_NAME_MAX_LENGTH;
  const invalid = !deleting && (!trimmed || tooLong);
  const client = useQueryClient();

  // Reuse the ID after a lost response. An unchanged retry must not undo a remote rename.
  function creationAttempt() {
    const attempt = (creation.current ??= { id: newTaskId(), name: trimmed, changed: false });
    if (attempt.name !== trimmed) {
      attempt.name = trimmed;
      attempt.changed = true;
    }
    return attempt;
  }

  const save = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      switch (edit.type) {
        case 'newMatrix': {
          const attempt = creationAttempt();
          const { matrix } = await createMatrix(attempt.id, edit.project, trimmed);
          if (attempt.changed && matrix.name !== trimmed) await renameMatrix(matrix.id, trimmed);
          break;
        }
        case 'renameMatrix':
          await renameMatrix(edit.board.id, trimmed);
          break;
        case 'deleteMatrix': {
          const { deleted_at } = await deleteMatrix(edit.board.id);
          showToast({
            kind: 'matrixDeleted',
            title: edit.board.name,
            undo: () => {
              void restoreMatrix(edit.board.id, deleted_at)
                .catch(() => showToast({ kind: 'undoUnavailable' }))
                .finally(() => client.invalidateQueries({ queryKey: matrixDataQuery.queryKey }));
            },
          });
          break;
        }
        case 'newBoard': {
          const attempt = creationAttempt();
          const created = await createBoard(
            attempt.id,
            edit.project,
            trimmed,
            t.boards.defaultColumns,
          );
          if (attempt.changed && created.board.name !== trimmed) {
            created.board = await renameBoard(created.board.id, trimmed);
          }
          return created;
        }
        case 'newColumn': {
          const attempt = creationAttempt();
          const saved = await createColumn(attempt.id, edit.board.id, trimmed);
          if (attempt.changed && saved.name !== trimmed) {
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
    onSuccess: async (created) => {
      if (matrix) {
        await client.invalidateQueries({ queryKey: matrixDataQuery.queryKey });
        onSaved(creation.current?.id);
        return;
      }
      const { queryKey } = boardDataQuery;
      if (created) {
        const { board, columns } = created;
        client.setQueryData(
          queryKey,
          (data) =>
            data && {
              ...data,
              boards: [...data.boards.filter((item) => item.id !== board.id), board],
              columns: [...data.columns.filter((item) => item.board !== board.id), ...columns],
            },
        );
        void client.invalidateQueries({ queryKey });
      } else {
        await client.invalidateQueries({ queryKey });
      }
      onSaved(creation.current?.id);
    },
  });

  return (
    <DialogShell
      title={title}
      titleId={titleId}
      testid="board-dialog"
      scrimClassName="form-scrim"
      preventDismiss={save.isPending}
      fitVisualViewport
      onClose={onClose}
    >
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {deleting ? (
          <p>{matrix ? t.boards.deleteMatrixPrompt : t.boards.deleteBoardPrompt}</p>
        ) : (
          <label className="field">
            <span className="field-label">
              {matrix ? t.boards.matrixName : column ? t.boards.columnName : t.boards.boardName}
            </span>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={tooLong || undefined}
              aria-describedby={tooLong ? lengthId : undefined}
              autoComplete="off"
              onFocus={(event) => {
                if (edit.type === 'newMatrix') event.target.select();
              }}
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
        <div className="dialog-form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={onClose}
          >
            {t.projects.cancel}
          </button>
          <button
            type="submit"
            className={`button ${deleting ? 'project-danger' : 'button-primary'}`}
            disabled={save.isPending || invalid}
          >
            {deleting ? t.task.delete : t.projects.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
