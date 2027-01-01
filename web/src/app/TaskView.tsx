import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { Fragment, useState } from 'react';
import { flushSync } from 'react-dom';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { t } from '@/i18n/en';
import { isBlocked } from '@/lib/blockers';
import { pillStateOf } from '@/lib/boards';
import {
  projectsQuery,
  taskQuery,
  worksetQuery,
  type Area,
  type Project,
  type Task,
} from '@/lib/tasks';

import { useBlockerContext } from './blockerContext';
import { MoveButton } from './MoveTask';
import { showChecklist, TaskChecklist } from './TaskChecklist';
import { renameTask, runAction } from './taskCommands';
import { TaskContextSheet } from './TaskContextSheet';
import { TaskDetails } from './TaskDetails';
import { TaskNote } from './TaskNote';
import { TaskProgressUpdates } from './TaskProgressUpdates';
import { StatusPill } from './TaskRow';
import { TaskTitle } from './TaskTitle';
import { TodayMarkButton } from './TodayMarkButton';
import { useBoardData } from './useBoardData';
import { useBoardUpdates } from './useBoardUpdates';
import { useChecklist } from './useChecklist';
import { usePhoneLayout } from '@/components/phoneLayout';
import { useCompleteTask, useTaskActions } from './useTaskActions';

/**
 * Task view (GLOSSARY.md) der ausgewaehlten Task. Am PC mit schwebendem Inspector rechts, am iPhone
 * als eigener Bildschirm mit Zurueck, Menue (…) oben und Action bar unten.
 */
export function TaskView(): React.JSX.Element {
  const { taskId } = useParams({ from: '/app/tasks/$taskId' });
  const { fromProject } = useSearch({ from: '/app/tasks/$taskId' });
  const workset = useQuery(worksetQuery);
  const projects = useQuery(projectsQuery);
  const worksetTask = workset.data?.find((item) => item.id === taskId);
  const detail = useQuery({
    ...taskQuery(taskId),
    enabled: !workset.isPending && worksetTask === undefined,
  });
  const task = worksetTask ?? detail.data ?? undefined;

  const project = projects.data?.find((item) => item.id === task?.project);
  const area = task?.area;
  useBoardUpdates(task?.project ? 'details' : false);

  return (
    <main className="task-view task-detail" data-project-color={project?.color}>
      <header className="task-topbar">
        {fromProject === undefined ? (
          <Link to="/" className="icon-button task-back" aria-label={t.task.back}>
            <Icon name="chevronLeft" />
          </Link>
        ) : (
          <Link
            to="/projects/$projectId"
            params={{ projectId: fromProject }}
            className="icon-button task-back"
            aria-label={t.task.back}
          >
            <Icon name="chevronLeft" />
          </Link>
        )}
        <TaskBreadcrumb area={area} project={project} />
        {task?.deleted_at === '' ? <TaskActionSheet key={task.id} task={task} /> : null}
      </header>

      {task === undefined ? (
        detail.isError ? (
          <LoadError
            className="task-view-quiet"
            message={t.task.loadFailed}
            retry={() => void detail.refetch()}
          />
        ) : detail.isPending ? (
          <p className="task-view-quiet" role="status">
            {t.inbox.loading}
          </p>
        ) : (
          <p className="task-view-quiet">{t.task.notFound}</p>
        )
      ) : (
        <>
          <div className="task-body">
            {task.deleted_at === '' ? (
              <Fragment key={task.id}>
                <TaskTitle task={task} onRename={renameTask} />
                <TaskContent task={task} />
              </Fragment>
            ) : (
              <>
                {/* Im Trash nur lesbar; zurueck kommt sie ueber Restore oder Undo. */}
                <h1 className="task-title-heading">
                  <span className="task-title">{task.title}</span>
                </h1>
                <p className="task-view-quiet">{t.task.inTrash}</p>
              </>
            )}
          </div>
          {task.deleted_at === '' ? (
            <>
              <Inspector task={task} project={project} />
              <ActionBar task={task} project={project} />
            </>
          ) : null}
        </>
      )}
    </main>
  );
}

function TaskContent({ task }: { task: Task }) {
  return (
    <div className="task-content">
      <TaskNote task={task} />
      <TaskChecklist taskId={task.id} />
    </div>
  );
}

function TaskBreadcrumb({
  area,
  project,
  onProjectClick,
}: {
  area: Area | '' | undefined;
  project: Project | undefined;
  onProjectClick?: () => void;
}) {
  if (!area) return null;
  return (
    <div className="task-breadcrumb">
      <span>{t.areaFilter.options[area]}</span>
      {project ? (
        <>
          <span aria-hidden="true">{t.task.breadcrumbSeparator}</span>
          <Link
            to="/projects/$projectId"
            params={{ projectId: project.id }}
            onClick={onProjectClick}
          >
            <ProjectSymbol symbol={project.symbol} />
            <span>{project.name}</span>
          </Link>
        </>
      ) : null}
    </div>
  );
}

function DesktopActions({ task }: { task: Task }) {
  return (
    <>
      <TaskStatus task={task} />
      <TaskActions task={task} />
    </>
  );
}

export function BoardTask({
  task,
  project,
  onClose,
}: {
  task: Task;
  project: Project;
  onClose: () => void;
}) {
  return (
    <aside className="board-task" aria-label={task.title}>
      <header>
        <TaskBreadcrumb area={project.area} project={project} onProjectClick={onClose} />
        <TaskMenu task={task} />
        <button
          className="icon-button"
          type="button"
          aria-label={t.boards.closeTask}
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </header>
      <div className="board-task-body">
        <TaskTitle task={task} onRename={renameTask} />
        <DesktopActions task={task} />
        <TaskContent task={task} />
        <TaskDetails task={task} project={project} onProjectClick={onClose} />
        <TaskProgressUpdates taskId={task.id} />
      </div>
    </aside>
  );
}

function TaskStatus({ task }: { task: Task }): React.JSX.Element {
  const { tasks, blockedBy } = useBlockerContext();
  const blocked = isBlocked(task, tasks, blockedBy);
  const boards = useBoardData(!!task.project);
  const { data: items = [] } = useChecklist(task.id);
  return (
    <div className="task-status">
      <StatusPill state={pillStateOf(task, tasks, blockedBy, items, boards)} />
      <TodayMarkButton task={task} blocked={blocked} />
    </div>
  );
}

/** Keep the open layout while the workset already counts the task as done. */
function TaskActions({ task, phone }: { task: Task; phone?: { project: Project | undefined } }) {
  const { complete, checking, busy } = useCompleteTask(task);
  const showOpenActions = busy || task.status === 'open';
  const primary = (
    <button
      type="button"
      className={showOpenActions ? 'button button-primary complete' : 'button button-secondary'}
      aria-disabled={busy || undefined}
      onClick={showOpenActions ? complete : () => void runAction(task.id, 'reopen')}
    >
      <span>{showOpenActions ? t.task.complete : t.task.reopen}</span>
      {checking && <Icon name="complete" />}
    </button>
  );
  return (
    <div className="task-actions" data-with-move={phone && showOpenActions ? true : undefined}>
      {phone ? (
        <ContextButton key={`context-${task.id}`} task={task} project={phone.project} />
      ) : (
        primary
      )}
      {showOpenActions && (
        <MoveButton
          disabled={busy}
          key={task.id}
          task={task}
          placement={phone ? 'action-bar' : 'inspector'}
        />
      )}
      {phone && primary}
    </div>
  );
}

function TaskMenu({ task }: { task: Task }): React.JSX.Element {
  const act = useTaskActions();
  return (
    <Menu
      align="end"
      triggerClassName="icon-button"
      triggerLabel={t.task.more}
      trigger={<Icon name="more" />}
    >
      {(close) => (
        <MenuItem
          icon={<Icon name="trash" />}
          label={t.task.delete}
          danger
          onSelect={() => {
            close();
            act(task, 'delete');
          }}
        />
      )}
    </Menu>
  );
}

function TaskActionSheet({ task }: { task: Task }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const act = useTaskActions();

  return (
    <div className="task-sheet-trigger">
      <button
        type="button"
        className="icon-button"
        aria-label={t.task.more}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="more" />
      </button>
      {open ? (
        <ActionSheet title={t.task.more} testid="task-actions" onClose={() => setOpen(false)}>
          <button
            type="button"
            className="menu-item"
            data-danger
            onClick={() => {
              setOpen(false);
              act(task, 'delete');
            }}
          >
            <Icon name="trash" />
            {t.task.delete}
          </button>
        </ActionSheet>
      ) : null}
    </div>
  );
}

/** Inspector (GLOSSARY.md), Beschriftung "Context": Status und Aktionen, schwebend am PC. */
function Inspector({
  task,
  project,
}: {
  task: Task;
  project: Project | undefined;
}): React.JSX.Element | null {
  const phone = usePhoneLayout();
  if (phone) return null;

  return (
    <aside className="inspector" aria-labelledby="inspector-title">
      <header className="inspector-header">
        <h2 id="inspector-title" className="inspector-title">
          {t.inspector.title}
        </h2>
        <TaskMenu task={task} />
      </header>
      <DesktopActions task={task} />
      <TaskDetails key={task.id} task={task} project={project} />
      <TaskProgressUpdates key={`progress-${task.id}`} taskId={task.id} />
    </aside>
  );
}

/** Action bar (GLOSSARY.md): Status und Complete bzw. Reopen am unteren Rand am iPhone. */
function ActionBar({
  task,
  project,
}: {
  task: Task;
  project: Project | undefined;
}): React.JSX.Element | null {
  const phone = usePhoneLayout();
  if (!phone) return null;
  return (
    <div className="action-bar">
      <TaskStatus task={task} />
      <TaskActions task={task} phone={{ project }} />
    </div>
  );
}

function ContextButton({
  task,
  project,
}: {
  task: Task;
  project: Project | undefined;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="button button-secondary"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          event.currentTarget.focus();
          setOpen(true);
        }}
      >
        {t.inspector.title}
      </button>
      {open ? (
        <TaskContextSheet
          task={task}
          project={project}
          onClose={() => setOpen(false)}
          onShowChecklist={() => {
            // The closed sheet returns the focus first, then the Checklist takes it.
            flushSync(() => setOpen(false));
            showChecklist();
          }}
        />
      ) : null}
    </>
  );
}
