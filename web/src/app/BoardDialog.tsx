import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';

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
import { BOARD_NAME_MAX_LENGTH, boardsCollection, type Board, type Column } from '@/lib/boards';
import { isConflict } from '@/lib/errors';
import { newTaskId } from '@/lib/taskActions';

import { createMatrix, matrixDataQuery, renameMatrix } from '@/lib/matrixRecords';
import { createTimeline, renameTimeline, timelineDataQuery } from '@/lib/timelineRecords';
import { removeMatrix } from './cardCommands';
import { dropDraftsIn, useCreationDraft, type CreationDraft } from './creationDraft';
import { removeTimeline } from './periodCommands';

/** Matrix and Timeline share everything here but their calls and texts. */
const toolCalls = {
  matrix: {
    create: async (...args: Parameters<typeof createMatrix>) =>
      (await createMatrix(...args)).matrix,
    rename: renameMatrix,
    remove: removeMatrix,
    queryKey: matrixDataQuery.queryKey,
  },
  timeline: {
    create: async (...args: Parameters<typeof createTimeline>) =>
      (await createTimeline(...args)).timeline,
    rename: renameTimeline,
    remove: removeTimeline,
    queryKey: timelineDataQuery.queryKey,
  },
};

export type BoardEdit =
  | { type: 'newTool'; kind: keyof typeof toolCalls; project: string }
  | {
      type: 'renameTool' | 'deleteTool';
      kind: keyof typeof toolCalls;
      tool: { id: string; name: string };
    }
  | { type: 'newBoard'; project: string }
  | { type: 'renameBoard' | 'deleteBoard'; board: Board }
  | { type: 'newColumn'; board: Board }
  | { type: 'renameColumn'; column: Column };

function titleOf(edit: BoardEdit): string {
  switch (edit.type) {
    case 'newTool':
      return t.boards.tools[edit.kind].create;
    case 'renameTool':
      return t.boards.tools[edit.kind].rename;
    case 'deleteTool':
      return t.boards.tools[edit.kind].deleteTitle(edit.tool.name);
    case 'deleteBoard':
      return t.boards.deleteBoardTitle(edit.board.name);
    default:
      return t.boards[edit.type];
  }
}

type BoardDraft = CreationDraft & {
  /** The last name sent, and whether it was ever a different one before. */
  sent?: { name: string; changed: boolean };
};

/** A new Board, Matrix or Timeline belongs to its Project, a new Column to its Board. */
function placeOf(edit: BoardEdit): string[] | undefined {
  if (edit.type === 'newColumn') return [edit.type, edit.board.project, edit.board.id];
  if (edit.type === 'newTool') return [edit.type, edit.kind, edit.project];
  return 'project' in edit ? [edit.type, edit.project] : undefined;
}

export function BoardDialog({
  edit,
  onClose,
  onSaved,
}: {
  edit: BoardEdit;
  onClose: () => void;
  /** `created`: ID of the new Board, Column, Matrix or Timeline. */
  onSaved: (created: string | undefined) => void;
}): React.JSX.Element {
  const titleId = useId();
  const lengthId = useId();
  const place = placeOf(edit);
  const creating = place !== undefined;
  const tool =
    'kind' in edit ? { ...t.boards.tools[edit.kind], ...toolCalls[edit.kind] } : undefined;
  const { draft, update, drop } = useCreationDraft<BoardDraft>(place, () => {
    let name = '';
    if (edit.type === 'newTool') name = t.boards.tools[edit.kind].name;
    if (edit.type === 'renameTool') name = edit.tool.name;
    if (edit.type === 'renameBoard') name = edit.board.name;
    if (edit.type === 'renameColumn') name = edit.column.name;
    return { id: newTaskId(), name };
  });
  const { id, name } = draft;
  const deleting = edit.type === 'deleteBoard' || edit.type === 'deleteTool';
  const title = titleOf(edit);
  const column = edit.type === 'newColumn' || edit.type === 'renameColumn';
  const trimmed = name.trim();
  const tooLong = [...trimmed].length > BOARD_NAME_MAX_LENGTH;
  const invalid = !deleting && (!trimmed || tooLong);
  const client = useQueryClient();

  /**
   * Notes what is being sent. Returns whether the name differs from an earlier attempt: after a lost response, an
   * unchanged retry must not undo a remote rename.
   */
  function recordAttempt(): boolean {
    const { sent } = draft;
    const changed = sent !== undefined && (sent.changed || sent.name !== trimmed);
    update({ sent: { name: trimmed, changed } });
    return changed;
  }

  const save = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      switch (edit.type) {
        case 'newTool': {
          const { create, rename } = toolCalls[edit.kind];
          const changed = recordAttempt();
          const saved = await create(id, edit.project, trimmed);
          if (changed && saved.name !== trimmed) await rename(saved.id, trimmed);
          break;
        }
        case 'renameTool':
          await toolCalls[edit.kind].rename(edit.tool.id, trimmed);
          break;
        case 'deleteTool':
          await toolCalls[edit.kind].remove(edit.tool);
          dropDraftsIn(edit.tool.id);
          break;
        case 'newBoard': {
          const changed = recordAttempt();
          const created = await createBoard(id, edit.project, trimmed, t.boards.defaultColumns);
          if (changed && created.board.name !== trimmed) {
            created.board = await renameBoard(created.board.id, trimmed);
          }
          return created;
        }
        case 'newColumn': {
          const changed = recordAttempt();
          const saved = await createColumn(id, edit.board.id, trimmed);
          if (changed && saved.name !== trimmed) {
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
          await deleteBoardRecord(boardsCollection, edit.board.id);
          dropDraftsIn(edit.board.id);
          break;
      }
    },
    onError: () => update({ failed: true }),
    onSuccess: async (created) => {
      drop();
      if (tool) {
        await client.invalidateQueries({ queryKey: tool.queryKey });
        onSaved(creating ? id : undefined);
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
      onSaved(creating ? id : undefined);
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
          <p>{tool?.deletePrompt ?? t.boards.deleteBoardPrompt}</p>
        ) : (
          <label className="field">
            <span className="field-label">
              {tool?.nameField ?? (column ? t.boards.columnName : t.boards.boardName)}
            </span>
            <input
              className="input"
              value={name}
              onChange={(event) => update({ name: event.target.value })}
              aria-invalid={tooLong || undefined}
              aria-describedby={tooLong ? lengthId : undefined}
              autoComplete="off"
              onFocus={(event) => {
                if (edit.type === 'newTool' && name === tool?.name) event.target.select();
              }}
              autoFocus
              readOnly={save.isPending}
            />
            {tooLong ? (
              <span className="field-error" id={lengthId}>
                {t.inputTooLong(BOARD_NAME_MAX_LENGTH)}
              </span>
            ) : null}
          </label>
        )}
        {draft.failed && !save.isPending ? (
          <p className="field-error" role="alert">
            {edit.type === 'newTool' && isConflict(save.error)
              ? t.boards.timelineExists
              : t.toast.notSaved}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={() => {
              drop();
              onClose();
            }}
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
