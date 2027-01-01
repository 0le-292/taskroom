import { skipToken, useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { PROGRESS_TEXT_MAX_LENGTH, type ProgressUpdate } from '@/lib/checklist';
import { formatDate } from '@/lib/format';
import { addProgressUpdate, progressUpdatesQuery, saveProgressUpdate } from '@/lib/progressUpdates';
import { newTaskId } from '@/lib/taskActions';

import { contextSaveKey } from './contextSaves';
import { putProgressUpdate, removeProgressUpdate } from './progressCommands';
import { queryClient } from './queryClient';
import { showToast } from './toast';

export interface ProgressUpdateActions {
  trigger: HTMLButtonElement;
  edit: () => void;
  remove: () => void;
  focusSection: () => void;
}

export function TaskProgressUpdates({
  taskId,
  onOpenActions,
}: {
  taskId: string;
  onOpenActions?: (actions: ProgressUpdateActions) => void;
}): React.JSX.Element {
  const updates = useQuery(progressUpdatesQuery(taskId));
  const [editing, setEditing] = useState<string>();
  const toggle = useRef<HTMLButtonElement>(null);
  const count = updates.data?.length;
  const remove = useMutation({
    networkMode: 'always',
    mutationKey: contextSaveKey(taskId, 'remove-progress-update'),
    mutationFn: removeProgressUpdate,
  });

  function stopEditing(): void {
    setEditing(undefined);
    toggle.current?.focus();
  }

  return (
    <DisclosureSection
      variant="context"
      className="task-progress"
      title={t.progressUpdates.title}
      count={count}
      toggleLabel={
        count === undefined ? undefined : t.progressUpdates.count(count.toLocaleString('de-DE'))
      }
      toggleRef={toggle}
    >
      <div className="task-progress-content">
        {updates.isPending ? <p className="move-note">{t.inbox.loading}</p> : null}
        {updates.isError ? (
          <LoadError
            className="move-note"
            message={t.progressUpdates.loadFailed}
            retry={() => void updates.refetch()}
          />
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
                    remove.mutate(update);
                  };

                  return (
                    <li key={update.id} className="task-progress-entry">
                      <div className="task-progress-entry-header">
                        <time dateTime={update.written_at.replace(' ', 'T')}>
                          {formatDate(update.written_at)}
                        </time>
                        {editing === update.id ||
                        (remove.isPending &&
                          remove.variables.id === update.id) ? null : onOpenActions ? (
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
                                  danger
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
                        <ProgressUpdateForm taskId={taskId} update={update} onDone={stopEditing} />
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
    </DisclosureSection>
  );
}

interface ProgressDraft {
  id: string;
  text: string;
  /** Mindestens einmal abgeschickt; der Server kann den Eintrag also schon haben. */
  sent: boolean;
  /** Nach dem ersten Abschicken geändert. */
  changed: boolean;
  /** Der letzte Versuch ist gescheitert. Bleibt auch nach dem Schließen des Formulars bekannt. */
  failed: boolean;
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
  const saveKey = contextSaveKey(taskId, 'progress-update', update?.id ?? 'new');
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
  const tooLong = Array.from(cleaned).length > PROGRESS_TEXT_MAX_LENGTH;
  const pending = useIsMutating({ mutationKey: saveKey, exact: true }) > 0;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const save = useMutation({
    mutationKey: saveKey,
    networkMode: 'always',
    onMutate: () => {
      patchDraft({ sent: true, failed: false });
    },
    onError: () => {
      patchDraft({ failed: true });
      // Without the form there is no place left for its own message.
      if (!mounted.current) showToast({ kind: 'notSaved' });
    },
    mutationFn: async (draft: ProgressDraft) => {
      const saved = await (update
        ? saveProgressUpdate(update.id, draft.text)
        : addProgressUpdate(taskId, draft));
      await putProgressUpdate(saved);
      await queryClient.resetQueries({ queryKey: draftKey, exact: true });
    },
  });
  const error = tooLong
    ? t.progressUpdates.tooLong(PROGRESS_TEXT_MAX_LENGTH)
    : draft?.failed
      ? t.toast.notSaved
      : undefined;

  function patchDraft(patch: Partial<ProgressDraft>): void {
    queryClient.setQueryData<ProgressDraft>(draftKey, (draft) => draft && { ...draft, ...patch });
  }

  function changeText(value: string): void {
    // Once the earlier attempt is in the list, further typing belongs to a new entry.
    const listed = queryClient
      .getQueryData(progressUpdatesQuery(taskId).queryKey)
      ?.some(({ id }) => id === queryClient.getQueryData<ProgressDraft>(draftKey)?.id);
    queryClient.setQueryData<ProgressDraft>(draftKey, (draft) => {
      const current = !update && listed ? undefined : draft;
      return {
        id: current?.id ?? update?.id ?? newTaskId(),
        text: value,
        sent: current?.sent ?? false,
        changed: current?.sent ?? false,
        failed: current?.failed ?? false,
      };
    });
    setInput(value);
  }

  return (
    <form
      className="task-progress-form"
      onSubmit={(event) => {
        event.preventDefault();
        const draft = queryClient.getQueryData<ProgressDraft>(draftKey);
        if (!draft || !cleaned || tooLong || pending) return;
        // Save becomes disabled. Keep Escape inside the Context sheet while the request runs.
        if (update) event.currentTarget.querySelector('textarea')?.focus({ preventScroll: true });
        save.mutate(
          { ...draft, text: cleaned },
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
          rows={update ? 2 : 1}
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
