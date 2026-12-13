import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useContext, useId, useState } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { formatDate } from '@/lib/format';
import { projectsQuery, worksetQuery, type Project, type Task } from '@/lib/tasks';
import { byArea, doneListOf, inboxOf, snoozedOf, waitingOf, type AreaFilter } from '@/lib/workset';

import { AppMenu } from './AppMenu';
import { AreaFilterContext, areaFilterOptions } from './areaFilter';
import { backToInbox } from './taskCommands';
import { TodayMarkButton } from './TodayMarkButton';
import { useTaskActions } from './useTaskActions';

/**
 * Sidebar (GLOSSARY.md): Kennung mit App menu, New task, Inbox (neueste oben) und die aufklappbare
 * Gruppen für Waiting, Snoozed und Done. Am iPhone ist sie der Startbildschirm, mit rundem Erfassen-Knopf unten rechts.
 */
export function Sidebar({
  onCapture,
  onAreaFilterChange,
}: {
  onCapture: () => void;
  onAreaFilterChange: (filter: AreaFilter) => void;
}): React.JSX.Element {
  const workset = useQuery(worksetQuery);
  const projects = useQuery(projectsQuery);
  const areaFilter = useContext(AreaFilterContext);
  const selectedId = useParams({ strict: false }).taskId;
  const now = new Date();
  const sidebarTasks = byArea(workset.data ?? [], areaFilter);
  const inbox = inboxOf(sidebarTasks, now);
  const groups = [
    { label: t.move.waiting, tasks: waitingOf(sidebarTasks) },
    { label: t.move.snoozed, tasks: snoozedOf(sidebarTasks) },
    { label: t.doneList.title, tasks: doneListOf(sidebarTasks, now) },
  ].filter(({ tasks }) => tasks.length > 0);
  const projectsById = new Map(projects.data?.map((project) => [project.id, project]));
  const showProjectLoadError =
    projects.isError &&
    [...inbox, ...groups.flatMap(({ tasks }) => tasks)].some(
      (task) => task.status === 'open' && task.project !== '' && !projectsById.has(task.project),
    );

  return (
    <nav className="sidebar" aria-label={t.inbox.title}>
      <header className="sidebar-header">
        <AppMenu />
      </header>

      <button type="button" className="button button-primary new-task" onClick={onCapture}>
        <Icon name="plus" />
        <span>{t.capture.open}</span>
        <kbd className="kbd">{t.capture.shortcut}</kbd>
      </button>

      <div className="area-filter" role="group" aria-label={t.areaFilter.label}>
        {areaFilterOptions.map((option) => (
          <button
            key={option}
            type="button"
            data-area={option}
            aria-pressed={option === areaFilter}
            onClick={() => onAreaFilterChange(option)}
          >
            {option === 'all' ? null : <span className="color-dot" aria-hidden="true" />}
            {t.areaFilter.options[option]}
          </button>
        ))}
      </div>

      <section className="sidebar-section" aria-labelledby="inbox-heading">
        <h2 id="inbox-heading" className="section-heading">
          <Icon name="inbox" />
          <span className="section-heading-label">{t.inbox.title}</span>
          {inbox.length > 0 ? <span className="count">{inbox.length}</span> : null}
        </h2>

        {workset.isPending ? (
          <p className="sidebar-quiet">{t.inbox.loading}</p>
        ) : workset.data === undefined ? null : inbox.length === 0 ? (
          <p className="sidebar-quiet inbox-zero">
            {areaFilter === 'all' ? t.inbox.zero : t.inbox.areaEmpty}
          </p>
        ) : (
          <ul className="task-list">
            {inbox.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                selected={task.id === selectedId}
                project={projectsById.get(task.project)}
              />
            ))}
          </ul>
        )}
        {workset.isError ? (
          <div className="sidebar-quiet" role="alert">
            <p>{t.inbox.loadFailed}</p>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => void workset.refetch()}
            >
              {t.inbox.retry}
            </button>
          </div>
        ) : null}
        {workset.isSuccess && showProjectLoadError ? (
          <div className="sidebar-quiet" role="alert">
            <p>{t.inbox.projectsLoadFailed}</p>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => void projects.refetch()}
            >
              {t.inbox.retry}
            </button>
          </div>
        ) : null}
      </section>

      {groups.length > 0 ? (
        <div className="sidebar-groups">
          {groups.map(({ label, tasks }) => (
            <TaskGroup key={label} label={label} count={tasks.length}>
              {tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  selected={task.id === selectedId}
                  project={projectsById.get(task.project)}
                />
              ))}
            </TaskGroup>
          ))}
        </div>
      ) : null}

      <button type="button" className="capture-fab" aria-label={t.capture.open} onClick={onCapture}>
        <Icon name="plus" />
      </button>
    </nav>
  );
}

function TaskRow({
  task,
  selected,
  project,
}: {
  task: Task;
  selected: boolean;
  project: Project | undefined;
}): React.JSX.Element {
  const act = useTaskActions();
  const done = task.status === 'done';
  const canReturn = !done && task.availability !== 'available';

  return (
    <li
      className={done ? 'task-row task-row-done' : 'task-row'}
      data-selected={selected || undefined}
    >
      {done ? (
        <span className="task-check" aria-hidden="true">
          <Icon name="circleCheck" />
        </span>
      ) : (
        <button
          type="button"
          className="task-check"
          aria-label={t.task.completeTask(task.title)}
          onClick={() => act(task, 'complete')}
        >
          <Icon name="circle" />
        </button>
      )}
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        className="task-row-link"
        aria-current={selected ? 'page' : undefined}
      >
        <span className="task-row-content">
          <span className="task-row-title">{task.title}</span>
          {!done && project ? (
            <span className="task-row-project" title={project.name}>
              <span
                className="color-dot"
                style={{ backgroundColor: `var(--project-${project.color})` }}
                aria-hidden="true"
              />
              <span className="task-row-title">{project.name}</span>
            </span>
          ) : null}
        </span>
        {!done && task.availability === 'snoozed' && task.snooze_date !== '' ? (
          <span className="task-row-date">{t.move.until(formatDate(task.snooze_date))}</span>
        ) : null}
      </Link>
      {canReturn ? (
        <button
          type="button"
          className="icon-button back-to-inbox"
          aria-label={t.move.backToInbox}
          title={t.move.backToInbox}
          onClick={() => void backToInbox(task.id)}
        >
          <Icon name="undo2" />
        </button>
      ) : (
        <TodayMarkButton task={task} iconOnly />
      )}
    </li>
  );
}

function TaskGroup({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: React.ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const listId = useId();

  return (
    <section className="sidebar-section" aria-label={label}>
      <h2 className="task-group-heading">
        <button
          type="button"
          className="task-group-toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="chevron" data-open={open || undefined}>
            <Icon name="chevronRight" />
          </span>
          <span className="section-heading-label">{label}</span>
          <span className="count">{count}</span>
        </button>
      </h2>
      <ul id={listId} className="task-list" hidden={!open}>
        {open ? children : null}
      </ul>
    </section>
  );
}
