import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';
import { formatDate, parseTimestamp, purgeDate } from '@/lib/format';
import { isLeaving, type ListRow } from '@/lib/listRows';
import { allDoneQuery, projectsQuery, worksetQuery, type Project, type Task } from '@/lib/tasks';
import { trashOf } from '@/lib/workset';

import { runAction } from './taskCommands';
import { ToolView } from './ToolView';
import { useListRows, useRowMotion } from './useListRows';

export function AllDoneView(): React.JSX.Element {
  return <HistoryView query={useQuery(allDoneQuery)} action="reopen" />;
}

export function TrashView(): React.JSX.Element {
  return <HistoryView query={useQuery(worksetQuery)} action="restore" />;
}

function HistoryView({
  query,
  action,
}: {
  query: UseQueryResult<Task[]>;
  action: 'reopen' | 'restore';
}) {
  const done = action === 'reopen';
  const copy = done ? t.allDone : t.trash;
  return (
    <ToolView title={copy.title}>
      {query.isPending ? (
        <p className="task-view-quiet" role="status">
          {t.inbox.loading}
        </p>
      ) : null}
      {query.isError ? (
        <LoadError
          className="task-view-quiet"
          message={t.inbox.loadFailed}
          retry={() => void query.refetch()}
        />
      ) : null}
      {query.data ? (
        <TaskHistoryList
          tasks={done ? query.data : trashOf(query.data)}
          action={action}
          empty={copy.empty}
        />
      ) : null}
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
  empty: string;
}): React.JSX.Element {
  const { rows, settle } = useListRows(tasks);
  const projects = useQuery(projectsQuery);
  const byId = new Map(projects.data?.map((project) => [project.id, project]));
  if (rows.length === 0)
    return (
      <p className="task-view-quiet" role="status">
        {empty}
      </p>
    );
  const missingProject =
    projects.isError && tasks.some((task) => task.project && !byId.has(task.project));
  return (
    <>
      {missingProject ? (
        <LoadError
          className="task-view-quiet"
          message={t.inbox.projectsLoadFailed}
          retry={() => void projects.refetch()}
        />
      ) : null}
      <ul className="tool-view-list">
        {rows.map((row) => (
          <TaskHistoryRow
            key={row.task.id}
            row={row}
            project={byId.get(row.task.project)}
            action={action}
            onSettled={() => settle(row.task.id)}
          />
        ))}
      </ul>
    </>
  );
}

function TaskHistoryRow({
  row,
  project,
  action,
  onSettled,
}: {
  row: ListRow;
  project: Project | undefined;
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
      data-project-color={project?.color}
      inert={leaving}
      aria-hidden={leaving || undefined}
    >
      {isDone ? (
        <TaskCheck done />
      ) : task.project ? (
        <ProjectSymbol symbol={project?.symbol ?? ''} />
      ) : (
        <Icon name="inbox" />
      )}
      <div className="task-history-text">
        <span className="task-history-task-title" title={task.title}>
          {task.title}
        </span>
        <span className="task-history-date">
          {project ? (
            <span className="history-project" title={project.name}>
              {project.name}
            </span>
          ) : null}
          {date ? <span>{date}</span> : null}
        </span>
      </div>
      <button
        type="button"
        className="button button-secondary"
        onClick={() => void runAction(task.id, action)}
      >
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
