import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';
import { formatDate, parseTimestamp, purgeDate } from '@/lib/format';
import { isLeaving, type ListRow } from '@/lib/listRows';
import { allDoneQuery, worksetQuery, type Task } from '@/lib/tasks';
import { trashOf } from '@/lib/workset';

import { runAction } from './taskCommands';
import { ToolView } from './ToolView';
import { useListRows, useRowMotion } from './useListRows';

export function AllDoneView(): React.JSX.Element {
  const allDone = useQuery(allDoneQuery);

  return (
    <ToolView title={t.allDone.title}>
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
      {allDone.data ? (
        <TaskHistoryList
          tasks={allDone.data}
          action="reopen"
          empty={
            <p className="task-view-quiet" role="status">
              {t.allDone.empty}
            </p>
          }
        />
      ) : null}
    </ToolView>
  );
}

export function TrashView(): React.JSX.Element {
  const workset = useQuery(worksetQuery);
  const trash = workset.data ? trashOf(workset.data) : [];

  return (
    <ToolView title={t.trash.title}>
      {workset.isPending ? null : (
        <TaskHistoryList
          tasks={trash}
          action="restore"
          empty={<p className="task-view-quiet">{t.trash.empty}</p>}
        />
      )}
    </ToolView>
  );
}

function TaskHistoryList({
  tasks,
  action,
  empty,
}: {
  tasks: Task[];
  action: 'reopen' | 'restore';
  empty: ReactNode;
}): React.JSX.Element {
  const { rows, settle } = useListRows(tasks);
  if (rows.length === 0) return <>{empty}</>;
  return (
    <ul className="tool-view-list">
      {rows.map((row) => (
        <TaskHistoryRow
          key={row.task.id}
          row={row}
          action={action}
          onSettled={() => settle(row.task.id)}
        />
      ))}
    </ul>
  );
}

function TaskHistoryRow({
  row,
  action,
  onSettled,
}: {
  row: ListRow;
  action: 'reopen' | 'restore';
  onSettled: () => void;
}): React.JSX.Element {
  const { task, phase } = row;
  const ref = useRowMotion(phase, onSettled);
  const leaving = isLeaving(row);
  const isDone = action === 'reopen';
  const date = historyDate(task, action);
  return (
    <li
      ref={ref}
      className={isDone ? 'task-history-row task-row-done' : 'task-history-row'}
      inert={leaving}
      aria-hidden={leaving || undefined}
    >
      {isDone ? (
        <span className="task-check">
          <TaskCheck done />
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
}

function historyDate(task: Task, action: 'reopen' | 'restore'): string | undefined {
  if (action === 'restore') {
    return t.trash.deletedOn(formatDate(task.deleted_at), purgeDate(task.deleted_at));
  }
  return parseTimestamp(task.completed_at)
    ? t.allDone.completedOn(formatDate(task.completed_at))
    : undefined;
}
