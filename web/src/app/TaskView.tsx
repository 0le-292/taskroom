import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { Fragment, useState } from 'react';
import { flushSync } from 'react-dom';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { isBlocked } from '@/lib/blockers';
import { boardDataQuery } from '@/lib/boardRecords';
import { pillStateOf } from '@/lib/boards';
import { rowProgress } from '@/lib/checklist';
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
import { showChecklist, TaskChecklist, TaskChecklistProgress } from './TaskChecklist';
import { renameTask } from './taskCommands';
import { TaskContextSheet } from './TaskContextSheet';
import { TaskDetails } from './TaskDetails';
import { TaskNote } from './TaskNote';
import { TaskProgressUpdates } from './TaskProgressUpdates';
import { StatusPill } from './TaskRow';
import { TaskTitle } from './TaskTitle';
import { TodayMarkButton } from './TodayMarkButton';
import { useBoardUpdates } from './useBoardUpdates';
import { useChecklist } from './useChecklist';
import { usePhoneLayout, useTaskActions } from './useTaskActions';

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
    <main className="task-view task-detail">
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
        {area ? (
          <div className="task-breadcrumb" data-area={area}>
            <span
              className="color-dot"
              style={project ? { backgroundColor: `var(--project-${project.color})` } : undefined}
              aria-hidden="true"
            />
            <span>{t.areaFilter.options[area]}</span>
            {project ? (
              <>
                <span aria-hidden="true">/</span>
                <Link to="/projects/$projectId" params={{ projectId: project.id }}>
                  {project.name}
                </Link>
              </>
            ) : null}
          </div>
        ) : null}
        {task?.deleted_at === '' ? <TaskActionSheet key={task.id} task={task} /> : null}
      </header>

      {task === undefined ? (
        detail.isError ? (
          <div className="task-view-quiet" role="alert">
            <p>{t.task.loadFailed}</p>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => void detail.refetch()}
            >
              {t.inbox.retry}
            </button>
          </div>
        ) : detail.isPending ? null : (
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

function DesktopActions({ task }: { task: Task }) {
  return (
    <>
      <TaskStatus task={task} />
      <div className="task-actions">
        <PrimaryAction task={task} />
        {task.status === 'open' ? (
          <MoveButton key={task.id} task={task} placement="inspector" />
        ) : null}
      </div>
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
        <Link to="/projects/$projectId" params={{ projectId: project.id }} onClick={onClose}>
          {project.name}
        </Link>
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
        <TaskDetails task={task} project={project} />
        <TaskProgressUpdates taskId={task.id} />
      </div>
    </aside>
  );
}

function TaskStatus({ task }: { task: Task }): React.JSX.Element {
  const { tasks, blockedBy } = useBlockerContext();
  const blocked = isBlocked(task, tasks, blockedBy);
  const boards = useQuery({ ...boardDataQuery, enabled: !!task.project, refetchOnMount: false });
  const { data: items = [] } = useChecklist(task.id);
  return (
    <div className="task-status">
      <StatusPill
        state={pillStateOf(
          task,
          tasks,
          blockedBy,
          items,
          boards.isSuccess ? boards.data : undefined,
        )}
        progress={rowProgress(task, items)}
      />
      <TodayMarkButton task={task} blocked={blocked} />
    </div>
  );
}

/** Hauptknopf: Complete bei offener, Reopen bei erledigter Task (User Stories 16 und 20). */
function PrimaryAction({ task }: { task: Task }): React.JSX.Element {
  const act = useTaskActions();
  if (task.status === 'done') {
    return (
      <button type="button" className="button button-quiet" onClick={() => act(task, 'reopen')}>
        <Icon name="restore" />
        <span>{t.task.reopen}</span>
      </button>
    );
  }
  return (
    <button type="button" className="button button-primary" onClick={() => act(task, 'complete')}>
      <Icon name="check" />
      <span>{t.task.complete}</span>
    </button>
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

function InspectorAssignment({
  area,
  project,
}: {
  area: Area;
  project: Project | undefined;
}): React.JSX.Element {
  const areaName = t.areaFilter.options[area];

  if (!project) {
    return (
      <div className="inspector-assignment" data-area={area}>
        <span className="color-dot" aria-hidden="true" />
        <span>{areaName}</span>
      </div>
    );
  }

  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      className="inspector-assignment"
    >
      <span
        className="color-dot"
        style={{ backgroundColor: `var(--project-${project.color})` }}
        aria-hidden="true"
      />
      <span className="inspector-assignment-text">
        <span>{project.name}</span>
        <span className="inspector-assignment-area">{areaName}</span>
      </span>
      <Icon name="chevronRight" />
    </Link>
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
      {task.area ? <InspectorAssignment area={task.area} project={project} /> : null}
      <TaskDetails key={task.id} task={task} project={project} />
      <TaskProgressUpdates key={`progress-${task.id}`} taskId={task.id} />
      <TaskChecklistProgress taskId={task.id} onShow={showChecklist} />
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
}): React.JSX.Element {
  const phone = usePhoneLayout();
  return (
    <div className="action-bar">
      <TaskStatus task={task} />
      <div className="task-actions" data-with-move={task.status === 'open' || undefined}>
        {task.status === 'open' ? (
          <MoveButton key={task.id} task={task} placement="action-bar" />
        ) : null}
        <PrimaryAction task={task} />
        {phone ? <ContextButton key={`context-${task.id}`} task={task} project={project} /> : null}
      </div>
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
