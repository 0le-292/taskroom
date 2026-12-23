import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { t } from '@/i18n/en';
import { addBlocker, blockedByQuery, removeBlocker } from '@/lib/blockedBy';
import { blockerChoicesOf } from '@/lib/blockers';
import { newTaskId } from '@/lib/taskActions';
import { allDoneQuery, worksetQuery, type Task } from '@/lib/tasks';

import { refreshBlockers } from './blockerCommands';

export function TaskBlockers({
  task,
  onPick,
}: {
  task: Task;
  onPick: ((trigger: HTMLButtonElement) => void) | undefined;
}) {
  const pairs = useQuery(blockedByQuery);
  const workset = useQuery(worksetQuery);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const related = (pairs.data ?? []).flatMap((pair) => {
    if (pair.task === task.id) return [{ id: pair.id, other: pair.blocker, by: true }];
    if (pair.blocker === task.id) return [{ id: pair.id, other: pair.task, by: false }];
    return [];
  });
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
  async function remove(id: string) {
    setBusy(true);
    setFailed(false);
    try {
      await removeBlocker(id);
    } catch {
      setFailed(true);
    } finally {
      await refreshBlockers();
      setBusy(false);
    }
  }
  function list(by: boolean) {
    return rows
      .filter((row) => row.by === by)
      .map(({ id, step }) => (
        <div key={id} className="blocker-row">
          <Link className="menu-item" to="/tasks/$taskId" params={{ taskId: step.id }} search={{}}>
            <Icon name={step.status === 'done' ? 'circleCheck' : 'circle'} />
            <span data-done={step.status === 'done' || undefined}>{step.title}</span>
          </Link>
          {by ? (
            <button
              type="button"
              className="icon-button"
              disabled={busy}
              aria-label={t.blockers.remove(step.title)}
              onClick={() => void remove(id)}
            >
              <Icon name="x" />
            </button>
          ) : null}
        </div>
      ));
  }
  const error = [pairs, workset, ...(missing ? [done] : [])].find((query) => query.isError);
  if (error && (!pairs.data || !workset.data))
    return <LoadError retry={() => void error.refetch()} />;
  if (!pairs.data || !workset.data) return <p className="move-note">{t.inbox.loading}</p>;
  return (
    <>
      <div className="blocker-heading">
        {t.blockers.by}
        {onPick ? (
          <button
            type="button"
            className="button button-quiet"
            aria-haspopup="dialog"
            onClick={(event) => onPick(event.currentTarget)}
          >
            {t.blockers.add}
          </button>
        ) : (
          <Menu
            align="end"
            className="blocker-menu"
            panelRole="region"
            trigger={t.blockers.add}
            triggerLabel={t.blockers.add}
            triggerClassName="button button-quiet"
            preventDismiss={busy}
          >
            {(close) => (
              <BlockerChoices
                task={task}
                busy={busy}
                onBusyChange={setBusy}
                onSaved={() => close(true)}
              />
            )}
          </Menu>
        )}
      </div>
      {error ? <LoadError retry={() => void error.refetch()} /> : null}
      {failed ? (
        <p className="move-note" role="alert">
          {t.blockers.removeFailed}
        </p>
      ) : null}
      {list(true)}
      {rows.some((row) => !row.by) ? (
        <>
          <div className="blocker-heading">{t.blockers.blocks}</div>
          {list(false)}
        </>
      ) : null}
    </>
  );
}

function LoadError({ retry }: { retry: () => void }) {
  return (
    <div className="move-note" role="alert">
      {t.blockers.loadFailed}
      <button type="button" className="button button-quiet" onClick={retry}>
        {t.inbox.retry}
      </button>
    </div>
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
}) {
  const pairs = useQuery(blockedByQuery);
  const workset = useQuery(worksetQuery);
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState<{ id: string; blocker: string }>();
  async function choose(blocker: string) {
    const id = attempt?.blocker === blocker ? attempt.id : newTaskId();
    onBusyChange(true);
    try {
      await addBlocker(id, task.id, blocker);
      await pairs.refetch();
      onSaved();
    } catch {
      setAttempt({ id, blocker });
      await refreshBlockers();
    } finally {
      onBusyChange(false);
    }
  }
  const choices = blockerChoicesOf(task, workset.data ?? [], pairs.data ?? [], search);
  return (
    <div className="blocker-choices">
      <input
        autoFocus
        className="input"
        type="search"
        aria-label={t.search.field}
        placeholder={t.search.field}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {attempt ? (
        <p role="alert" className="move-note">
          {t.blockers.addFailed}
        </p>
      ) : null}
      {pairs.isError || workset.isError ? (
        <LoadError retry={() => void refreshBlockers()} />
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
