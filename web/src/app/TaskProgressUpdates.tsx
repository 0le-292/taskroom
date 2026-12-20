import { skipToken, useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { formatDate } from '@/lib/format';
import {
  addProgressUpdate,
  deleteProgressUpdate,
  PROGRESS_UPDATE_MAX_LENGTH,
  progressUpdatesQuery,
  restoreProgressUpdate,
  saveProgressUpdate,
  type ProgressUpdate,
} from '@/lib/progressUpdates';
import { newTaskId } from '@/lib/taskActions';

import { queryClient } from './queryClient';
import { showToast } from './toast';

export interface ProgressUpdateActions {
  trigger: HTMLButtonElement;
  edit: () => void;
  remove: () => void;
  focusSection: () => void;
}

async function updateList(taskId: string, change: (updates: ProgressUpdate[]) => ProgressUpdate[]) {
  const { queryKey } = progressUpdatesQuery(taskId);
  await queryClient.cancelQueries({ queryKey, exact: true });
  queryClient.setQueryData<ProgressUpdate[]>(queryKey, (updates) => updates && change(updates));
  void queryClient.invalidateQueries({ queryKey, exact: true });
}

function putUpdate(update: ProgressUpdate): Promise<void> {
  return updateList(update.task, (updates) =>
    [...updates.filter(({ id }) => id !== update.id), update].sort((a, b) => {
      const first = `${a.written_at} ${a.id}`;
      const second = `${b.written_at} ${b.id}`;
      return first < second ? 1 : first > second ? -1 : 0;
    }),
  );
}

export function TaskProgressUpdates({
  taskId,
  onOpenActions,
}: {
  taskId: string;
  onOpenActions?: (actions: ProgressUpdateActions) => void;
}): React.JSX.Element {
  const updates = useQuery(progressUpdatesQuery(taskId));
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string>();
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const count = updates.data?.length.toLocaleString('de-DE');
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => {
      const deleted = await deleteProgressUpdate(id);
      await updateList(taskId, (list) => list.filter((update) => update.id !== id));
      return deleted;
    },
    onSuccess: (deleted) => {
      if (!deleted) return;
      showToast({
        kind: 'progressUpdateDeleted',
        undo: () => {
          void restoreProgressUpdate(deleted)
            .then(putUpdate)
            .catch(() => showToast({ kind: 'notSaved' }));
        },
      });
    },
    onError: () => {
      void queryClient.invalidateQueries({
        queryKey: progressUpdatesQuery(taskId).queryKey,
        exact: true,
      });
      showToast({ kind: 'notSaved' });
    },
  });

  function stopEditing(): void {
    setEditing(undefined);
    toggle.current?.focus();
  }

  return (
    <section className="task-progress">
      <button
        ref={toggle}
        type="button"
        className="menu-item task-progress-toggle"
        aria-controls={open ? panelId : undefined}
        aria-label={count === undefined ? undefined : t.progressUpdates.count(count)}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="flag" />
        {t.progressUpdates.title}
        {count === undefined ? null : <span className="task-progress-count">{count}</span>}
        <Icon name={open ? 'chevronDown' : 'chevronRight'} />
      </button>
      {open ? (
        <div id={panelId} className="task-progress-content">
          {updates.isPending ? <p className="move-note">{t.inbox.loading}</p> : null}
          {updates.isError ? (
            <div role="alert">
              <p className="move-note">{t.progressUpdates.loadFailed}</p>
              <button
                type="button"
                className="button button-quiet"
                onClick={() => void updates.refetch()}
              >
                {t.inbox.retry}
              </button>
            </div>
          ) : null}
          {updates.data ? (
            <>
              <ProgressUpdateForm taskId={taskId} />
              {updates.data.length > 0 ? (
                <ul className="task-progress-list" aria-label={t.progressUpdates.title}>
                  {updates.data.map((update) => {
                    const edit = () => setEditing(update.id);
                    const deleteUpdate = () => {
                      toggle.current?.focus();
                      remove.mutate(update.id);
                    };

                    return (
                      <li key={update.id} className="task-progress-entry">
                        <div className="task-progress-entry-header">
                          <time dateTime={update.written_at.replace(' ', 'T')}>
                            {formatDate(update.written_at)}
                          </time>
                          {editing === update.id ||
                          (remove.isPending &&
                            remove.variables === update.id) ? null : onOpenActions ? (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={t.progressUpdates.more}
                              aria-haspopup="dialog"
                              onClick={(event) =>
                                onOpenActions({
                                  trigger: event.currentTarget,
                                  edit,
                                  remove: deleteUpdate,
                                  focusSection: () => toggle.current?.focus(),
                                })
                              }
                            >
                              <Icon name="more" />
                            </button>
                          ) : (
                            <Menu
                              align="end"
                              triggerClassName="icon-button"
                              triggerLabel={t.progressUpdates.more}
                              trigger={<Icon name="more" />}
                            >
                              {(close) => (
                                <>
                                  <MenuItem
                                    icon={<Icon name="pencil" />}
                                    label={t.progressUpdates.edit}
                                    onSelect={() => {
                                      close();
                                      edit();
                                    }}
                                  />
                                  <MenuItem
                                    icon={<Icon name="trash" />}
                                    label={t.task.delete}
                                    onSelect={() => {
                                      close();
                                      deleteUpdate();
                                    }}
                                  />
                                </>
                              )}
                            </Menu>
                          )}
                        </div>
                        {editing === update.id ? (
                          <ProgressUpdateForm
                            taskId={taskId}
                            update={update}
                            onDone={stopEditing}
                          />
                        ) : (
                          <p className="task-progress-text">{update.text}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

interface ProgressDraft {
  id: string;
  text: string;
}

function ProgressUpdateForm({
  taskId,
  update,
  onDone,
}: {
  taskId: string;
  update?: ProgressUpdate;
  onDone?: () => void;
}): React.JSX.Element {
  const draftKey = ['progress-update-draft', taskId, update?.id ?? 'new'];
  // Keep the text and the create ID for the session even when the Context sheet is closed.
  const { data: draft } = useQuery<ProgressDraft>({
    queryKey: draftKey,
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const [input, setInput] = useState<string | null>(null);
  const errorId = useId();
  const text = input ?? draft?.text ?? update?.text ?? '';
  const cleaned = text.trim();
  const tooLong = Array.from(cleaned).length > PROGRESS_UPDATE_MAX_LENGTH;
  const pending = useIsMutating({ mutationKey: draftKey, exact: true }) > 0;
  const save = useMutation({
    mutationKey: draftKey,
    networkMode: 'always',
    mutationFn: async (draft: ProgressDraft) => {
      const saved = await (update
        ? saveProgressUpdate(update.id, draft.text)
        : addProgressUpdate(taskId, draft.id, draft.text));
      await putUpdate(saved);
      await queryClient.resetQueries({ queryKey: draftKey, exact: true });
    },
  });
  const error = tooLong ? t.progressUpdates.tooLong : save.isError ? t.toast.notSaved : undefined;

  function changeText(value: string): void {
    queryClient.setQueryData<ProgressDraft>(draftKey, (draft) => ({
      id: draft?.id ?? update?.id ?? newTaskId(),
      text: value,
    }));
    setInput(value);
  }

  return (
    <form
      className="task-progress-form"
      onSubmit={(event) => {
        event.preventDefault();
        const draft = queryClient.getQueryData<ProgressDraft>(draftKey);
        if (!draft || !cleaned || tooLong || pending) return;
        save.mutate(
          { id: draft.id, text: cleaned },
          {
            onSuccess: () => {
              setInput(null);
              onDone?.();
            },
          },
        );
      }}
    >
      <div className="task-progress-field">
        <textarea
          className="input"
          rows={2}
          aria-label={update ? t.progressUpdates.edit : t.progressUpdates.add}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={tooLong || undefined}
          placeholder={update ? undefined : t.progressUpdates.add}
          autoFocus={update !== undefined}
          readOnly={pending}
          value={text}
          onChange={(event) => changeText(event.target.value)}
        />
        {update ? null : (
          <button
            type="submit"
            className="button button-secondary task-progress-add"
            aria-label={t.progressUpdates.add}
            disabled={pending || !cleaned || tooLong}
          >
            <Icon name="plus" />
          </button>
        )}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="move-note">
          {error}
        </p>
      ) : null}
      {update ? (
        <div className="task-progress-form-actions">
          <button
            type="button"
            className="button button-quiet"
            disabled={pending}
            onClick={() => {
              void queryClient.resetQueries({ queryKey: draftKey, exact: true });
              onDone?.();
            }}
          >
            {t.progressUpdates.cancel}
          </button>
          <button
            type="submit"
            className="button button-secondary"
            disabled={pending || !cleaned || tooLong || cleaned === update.text}
          >
            {t.progressUpdates.save}
          </button>
        </div>
      ) : null}
    </form>
  );
}
