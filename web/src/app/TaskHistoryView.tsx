import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { formatDate, parseTimestamp, purgeDate } from '@/lib/format';
import { allDoneQuery, worksetQuery, type Task } from '@/lib/tasks';
import { trashOf } from '@/lib/workset';

import { runAction } from './taskCommands';

export function AllDoneView(): React.JSX.Element {
  const allDone = useQuery(allDoneQuery);
  const tasks = allDone.data ?? [];

  return (
    <TaskHistoryView title={t.allDone.title}>
      {allDone.isPending ? (
        <p className="task-view-quiet" role="status">
          {t.inbox.loading}
        </p>
      ) : null}
      {allDone.isError ? (
        <div className="task-view-quiet" role="alert">
          <p>{t.inbox.loadFailed}</p>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void allDone.refetch()}
          >
            {t.inbox.retry}
          </button>
        </div>
      ) : null}
      {allDone.isSuccess && tasks.length === 0 ? (
        <p className="task-view-quiet" role="status">
          {t.allDone.empty}
        </p>
      ) : null}
      {tasks.length > 0 ? <TaskHistoryList tasks={tasks} action="reopen" /> : null}
    </TaskHistoryView>
  );
}

export function TrashView(): React.JSX.Element {
  const workset = useQuery(worksetQuery);
  const trash = workset.data ? trashOf(workset.data) : [];

  return (
    <TaskHistoryView title={t.trash.title}>
      {workset.isPending ? null : trash.length === 0 ? (
        <p className="task-view-quiet">{t.trash.empty}</p>
      ) : (
        <TaskHistoryList tasks={trash} action="restore" />
      )}
    </TaskHistoryView>
  );
}

function TaskHistoryView({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <main className="task-view">
      <header className="task-topbar">
        <Link to="/" className="icon-button" aria-label={t.task.back}>
          <Icon name="chevronLeft" />
        </Link>
      </header>
      <div className="tool-view-body">
        <h1 className="tool-view-title">{title}</h1>
        {children}
      </div>
    </main>
  );
}

function TaskHistoryList({
  tasks,
  action,
}: {
  tasks: Task[];
  action: 'reopen' | 'restore';
}): React.JSX.Element {
  const isDone = action === 'reopen';
  return (
    <ul className="tool-view-list">
      {tasks.map((task) => {
        const date = historyDate(task, action);
        return (
          <li
            key={task.id}
            className={isDone ? 'task-history-row task-row-done' : 'task-history-row'}
          >
            {isDone ? (
              <span className="task-check">
                <Icon name="circleCheck" />
              </span>
            ) : null}
            <div className="task-history-text">
              <span className="task-history-task-title">{task.title}</span>
              {date === undefined ? null : <span className="task-history-date">{date}</span>}
            </div>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void runAction(task.id, action)}
            >
              <Icon name="restore" />
              <span>{isDone ? t.task.reopen : t.trash.restore}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function historyDate(task: Task, action: 'reopen' | 'restore'): string | undefined {
  if (action === 'restore') {
    return t.trash.deletedOn(formatDate(task.deleted_at), purgeDate(task.deleted_at));
  }
  return parseTimestamp(task.completed_at)
    ? t.allDone.completedOn(formatDate(task.completed_at))
    : undefined;
}
