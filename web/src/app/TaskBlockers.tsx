import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu } from '@/components/Menu';
import { t } from '@/i18n/en';
import { blockedByQuery } from '@/lib/blockedBy';
import { blockerChoicesOf } from '@/lib/blockers';
import { newTaskId } from '@/lib/taskActions';
import { allDoneQuery, worksetQuery, type Task } from '@/lib/tasks';

import { addBlocker, refreshBlockers, removeBlocker } from './blockerCommands';
import { contextSaveKey } from './contextSaves';
import { showToast } from './toast';

/** Die Verbindungen einer Task von ihr aus gesehen. */
type Direction = 'blockedBy' | 'blocks';

export function TaskBlockers({
  task,
  onAddBlocker,
}: {
  task: Task;
  /** Öffnet die Auswahl außerhalb (Context sheet); ohne Angabe ist sie ein Menü an `Add`. */
  onAddBlocker: ((trigger: HTMLButtonElement) => void) | undefined;
}): React.JSX.Element {
  const pairs = useQuery(blockedByQuery);
  const workset = useQuery(worksetQuery);
  const [adding, setAdding] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  const removal = useMutation({
    networkMode: 'always',
    mutationKey: contextSaveKey(task.id, 'remove-blocker'),
    mutationFn: removeBlocker,
    onError: () => {
      refreshBlockers();
      // Closed in the meantime: there is no place left for its own message.
      if (!heading.current) showToast({ kind: 'notSaved' });
    },
  });
  const busy = adding || removal.isPending;
  const related = (pairs.data ?? []).flatMap(
    (pair): { id: string; other: string; direction: Direction }[] => {
      if (pair.task === task.id)
        return [{ id: pair.id, other: pair.blocker, direction: 'blockedBy' }];
      if (pair.blocker === task.id) return [{ id: pair.id, other: pair.task, direction: 'blocks' }];
      return [];
    },
  );
  const tasks = new Map(workset.data?.map((step) => [step.id, step]));
  const missing = related.some((pair) => !tasks.has(pair.other));
  const done = useQuery({ ...allDoneQuery, enabled: missing });
  // Older completed tasks are outside the workset. Prefer current workset entries.
  if (missing) {
    for (const step of done.data ?? []) {
      if (!tasks.has(step.id)) tasks.set(step.id, step);
    }
  }
  const rows = related.flatMap((pair) => {
    const step = tasks.get(pair.other);
    return step?.deleted_at === '' && step.project === task.project ? [{ ...pair, step }] : [];
  });

  function remove(id: string): void {
    // The row disappears. Keep the focus, and with it Escape, inside the Context sheet.
    heading.current?.querySelector('button')?.focus();
    removal.mutate(id);
  }

  const error = [pairs, workset, ...(missing ? [done] : [])].find((query) => query.isError);
  const loadError = error ? (
    <LoadError
      className="move-note"
      message={t.blockers.loadFailed}
      retry={() => void error.refetch()}
    />
  ) : null;
  if (loadError && (!pairs.data || !workset.data)) return loadError;
  if (!pairs.data || !workset.data) return <p className="move-note">{t.inbox.loading}</p>;
  const blocks = rows.filter((row) => row.direction === 'blocks');
  return (
    <>
      <div className="blocker-heading" ref={heading}>
        {t.blockers.by}
        {onAddBlocker ? (
          <button
            type="button"
            className="button button-quiet"
            aria-haspopup="dialog"
            onClick={(event) => onAddBlocker(event.currentTarget)}
          >
            {t.blockers.add}
          </button>
        ) : (
          <Menu
            align="end"
            className="blocker-menu"
            panelRole="region"
            panelLabel={t.blockers.by}
            trigger={t.blockers.add}
            triggerLabel={t.blockers.add}
            triggerClassName="button button-quiet"
            preventDismiss={busy}
          >
            {(close) => (
              <BlockerChoices
                task={task}
                busy={busy}
                onBusyChange={setAdding}
                onSaved={() => close(true)}
              />
            )}
          </Menu>
        )}
      </div>
      {loadError}
      {removal.isError ? (
        <p className="move-note" role="alert">
          {t.blockers.removeFailed}
        </p>
      ) : null}
      <BlockerList
        label={t.blockers.by}
        rows={rows.filter((row) => row.direction === 'blockedBy')}
        busy={busy}
        onRemove={remove}
      />
      {blocks.length > 0 ? (
        <>
          <div className="blocker-heading">{t.blockers.blocks}</div>
          <BlockerList label={t.blockers.blocks} rows={blocks} busy={busy} />
        </>
      ) : null}
    </>
  );
}

function BlockerList({
  label,
  rows,
  busy,
  onRemove,
}: {
  label: string;
  rows: { id: string; step: Task }[];
  busy: boolean;
  onRemove?: (id: string) => void;
}): React.JSX.Element | null {
  if (rows.length === 0) return null;
  return (
    <ul className="blocker-list" aria-label={label}>
      {rows.map(({ id, step }) => {
        const isDone = step.status === 'done';
        return (
          <li key={id} className="blocker-row">
            <Link
              className="menu-item"
              to="/tasks/$taskId"
              params={{ taskId: step.id }}
              search={{}}
              aria-label={isDone ? t.blockers.done(step.title) : undefined}
            >
              <Icon name={isDone ? 'circleCheck' : 'circle'} />
              <span data-done={isDone || undefined}>{step.title}</span>
            </Link>
            {onRemove ? (
              <button
                type="button"
                className="icon-button"
                disabled={busy}
                aria-label={t.blockers.remove(step.title)}
                onClick={() => onRemove(id)}
              >
                <Icon name="x" />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function BlockerChoices({
  task,
  busy,
  onBusyChange,
  onSaved,
}: {
  task: Task;
  busy: boolean;
  onBusyChange: (value: boolean) => void;
  onSaved: () => void;
}): React.JSX.Element {
  const pairs = useQuery(blockedByQuery);
  const workset = useQuery(worksetQuery);
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState<{ id: string; blocker: string }>();
  const searchField = useRef<HTMLInputElement>(null);
  // The server may have saved the pair although its answer was lost.
  const failed =
    attempt !== undefined &&
    !pairs.data?.some((pair) => pair.task === task.id && pair.blocker === attempt.blocker);

  async function choose(blocker: string): Promise<void> {
    const id = attempt?.blocker === blocker ? attempt.id : newTaskId();
    onBusyChange(true);
    try {
      await addBlocker(id, task.id, blocker);
      onSaved();
    } catch {
      setAttempt({ id, blocker });
      refreshBlockers();
      // The message stands below the search field, which may be scrolled out of view.
      searchField.current?.focus();
    } finally {
      onBusyChange(false);
    }
  }

  const choices = blockerChoicesOf(task, workset.data ?? [], pairs.data ?? [], search);
  return (
    <div className="blocker-choices">
      <input
        ref={searchField}
        autoFocus
        className="input"
        type="search"
        aria-label={t.search.field}
        placeholder={t.search.field}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {failed ? (
        <p role="alert" className="move-note">
          {t.blockers.addFailed}
        </p>
      ) : null}
      {pairs.isError || workset.isError ? (
        <LoadError className="move-note" message={t.blockers.loadFailed} retry={refreshBlockers} />
      ) : choices.length === 0 ? (
        <p className="move-note">{t.search.empty}</p>
      ) : (
        choices.map(({ task: step, loop }) => (
          <button
            type="button"
            className="menu-item"
            key={step.id}
            disabled={busy || loop}
            onClick={() => void choose(step.id)}
          >
            <span>
              {step.title}
              {loop ? <small>{t.blockers.loop}</small> : null}
            </span>
          </button>
        ))
      )}
    </div>
  );
}
