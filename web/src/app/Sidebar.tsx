import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useRouterState } from '@tanstack/react-router';
import { useContext, useId, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { projectsQuery, worksetQuery } from '@/lib/tasks';
import { byArea, doneListOf, inboxOf, snoozedOf, waitingOf, type AreaFilter } from '@/lib/workset';

import { AppMenu } from './AppMenu';
import { AreaFilterContext, areaFilterOptions } from './areaFilter';
import { TaskSearchResults } from './TaskSearchResults';
import { TaskRow } from './TaskRow';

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
  const [search, setSearch] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const searchTerm = search.trim();
  const areaFilter = useContext(AreaFilterContext);
  const selectedId = useParams({ strict: false }).taskId;
  const projectsActive = useRouterState({
    select: (state) =>
      state.location.pathname.startsWith('/projects') ||
      typeof state.location.search.fromProject === 'string',
  });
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

  function clearSearch(): void {
    setSearch('');
    searchInput.current?.focus();
  }

  return (
    <nav
      className="sidebar"
      aria-label={t.inbox.title}
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          search !== '' &&
          event.target instanceof Element &&
          event.target.closest('.task-search-field, .task-search-results')
        ) {
          event.preventDefault();
          clearSearch();
        }
      }}
    >
      <header className="sidebar-header">
        <AppMenu />
      </header>

      <button type="button" className="button button-primary new-task" onClick={onCapture}>
        <Icon name="plus" />
        <span>{t.capture.open}</span>
        <kbd className="kbd">{t.capture.shortcut}</kbd>
      </button>

      <div className="task-search-field">
        <Icon name="search" />
        <input
          className="input"
          type="search"
          ref={searchInput}
          aria-label={t.search.field}
          placeholder={t.search.field}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        {search !== '' ? (
          <button
            type="button"
            className="icon-button"
            aria-label={t.search.clear}
            onClick={clearSearch}
          >
            <Icon name="x" />
          </button>
        ) : null}
      </div>

      <div className="sidebar-navigation">
        <h2 id="inbox-heading">
          <Link to="/" className="section-heading" data-active={!projectsActive || undefined}>
            <Icon name="inbox" />
            <span className="section-heading-label">{t.inbox.title}</span>
            <span className="count">{inbox.length.toLocaleString('de-DE')}</span>
          </Link>
        </h2>
        <Link to="/projects" className="section-heading" data-active={projectsActive || undefined}>
          <Icon name="folder" />
          <span className="section-heading-label">{t.projects.title}</span>
          {projects.data ? (
            <span className="count">{projects.data.length.toLocaleString('de-DE')}</span>
          ) : null}
        </Link>
      </div>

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

      {searchTerm !== '' ? (
        <TaskSearchResults term={searchTerm} selectedId={selectedId} projects={projectsById} />
      ) : null}

      <div hidden={searchTerm !== ''}>
        <section className="sidebar-section" aria-labelledby="inbox-heading">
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
      </div>

      <button type="button" className="capture-fab" aria-label={t.capture.open} onClick={onCapture}>
        <Icon name="plus" />
      </button>
    </nav>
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
