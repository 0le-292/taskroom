import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useContext, useId, useState } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { projectsQuery, worksetQuery, type Project, type Task } from '@/lib/tasks';
import { byArea, doneListOf, inboxOf, type AreaFilter } from '@/lib/workset';

import { AppMenu } from './AppMenu';
import { AreaFilterContext, areaFilterOptions } from './areaFilter';
import { useTaskActions } from './useTaskActions';

/**
 * Sidebar (GLOSSARY.md): Kennung mit App menu, New task, Inbox (neueste oben) und die aufklappbare
 * Done list. Am iPhone ist sie der Startbildschirm, mit rundem Erfassen-Knopf unten rechts.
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
  const done = doneListOf(sidebarTasks, now);
  const projectsById = new Map(projects.data?.map((project) => [project.id, project]));
  const showProjectLoadError =
    projects.isError &&
    inbox.some((task) => task.project !== '' && !projectsById.has(task.project));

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
        ) : workset.isError ? (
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
        ) : inbox.length === 0 ? (
          <p className="sidebar-quiet inbox-zero">
            {areaFilter === 'all' ? t.inbox.zero : t.inbox.areaEmpty}
          </p>
        ) : (
          <ul className="task-list">
            {inbox.map((task) => (
              <InboxRow
                key={task.id}
                task={task}
                selected={task.id === selectedId}
                project={projectsById.get(task.project)}
              />
            ))}
          </ul>
        )}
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

      {done.length > 0 ? <DoneList tasks={done} selectedId={selectedId} /> : null}

      <button type="button" className="capture-fab" aria-label={t.capture.open} onClick={onCapture}>
        <Icon name="plus" />
      </button>
    </nav>
  );
}

function InboxRow({
  task,
  selected,
  project,
}: {
  task: Task;
  selected: boolean;
  project: Project | undefined;
}): React.JSX.Element {
  const act = useTaskActions();

  return (
    <li className="task-row" data-selected={selected || undefined}>
      <button
        type="button"
        className="task-check"
        aria-label={t.task.completeTask(task.title)}
        onClick={() => act(task, 'complete')}
      >
        <Icon name="circle" />
      </button>
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        className="task-row-link inbox-row-link"
        aria-current={selected ? 'page' : undefined}
      >
        <span className="task-row-title">{task.title}</span>
        {project ? (
          <span className="task-row-project" title={project.name}>
            <span
              className="color-dot"
              style={{ backgroundColor: `var(--project-${project.color})` }}
              aria-hidden="true"
            />
            <span className="task-row-title">{project.name}</span>
          </span>
        ) : null}
      </Link>
    </li>
  );
}

/** Done list (GLOSSARY.md): zu Beginn zugeklappt, mit Anzahl, neueste zuerst. */
function DoneList({
  tasks,
  selectedId,
}: {
  tasks: Task[];
  selectedId: string | undefined;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const listId = useId();

  return (
    <section className="sidebar-section done-list">
      <h2 className="done-heading">
        <button
          type="button"
          className="done-toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="chevron" data-open={open || undefined}>
            <Icon name="chevronRight" />
          </span>
          <span className="section-heading-label">{t.doneList.title}</span>
          <span className="count">{tasks.length}</span>
        </button>
      </h2>
      {open ? (
        <ul id={listId} className="task-list">
          {tasks.map((task) => (
            <li
              key={task.id}
              className="task-row task-row-done"
              data-selected={task.id === selectedId || undefined}
            >
              <span className="task-check" aria-hidden="true">
                <Icon name="circleCheck" />
              </span>
              <Link
                to="/tasks/$taskId"
                params={{ taskId: task.id }}
                className="task-row-link"
                aria-current={task.id === selectedId ? 'page' : undefined}
              >
                <span className="task-row-title">{task.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
