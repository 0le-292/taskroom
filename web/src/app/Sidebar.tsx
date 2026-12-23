import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useRouterState } from '@tanstack/react-router';
import { useContext, useRef, useState } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import { openGroupsOf } from '@/lib/blockers';
import { projectsQuery } from '@/lib/tasks';
import { byArea, doneListOf, type AreaFilter } from '@/lib/workset';

import { AppMenu } from './AppMenu';
import { AreaFilterContext, areaFilterOptions } from './areaFilter';
import { useBlockerContext } from './blockerContext';
import { TaskRow } from './TaskRow';
import { TaskSearchResults } from './TaskSearchResults';

/**
 * Sidebar (GLOSSARY.md): Kennung mit App menu, New task, Inbox (neueste oben) und die aufklappbaren
 * Gruppen für Blocked, Waiting, Snoozed und Done. Am iPhone ist sie der Startbildschirm, mit rundem Erfassen-Knopf unten rechts.
 */
export function Sidebar({
  onCapture,
  onAreaFilterChange,
}: {
  onCapture: () => void;
  onAreaFilterChange: (filter: AreaFilter) => void;
}): React.JSX.Element {
  const { workset, pairs, tasks, blockedBy } = useBlockerContext();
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
  const { inbox, blocked, waiting, snoozed } = openGroupsOf(tasks, blockedBy, areaFilter);
  const loading = workset.isPending || pairs.isPending;
  const groups = [
    { label: t.blockers.blocked, tasks: blocked },
    { label: t.move.waiting, tasks: waiting },
    { label: t.move.snoozed, tasks: snoozed },
    { label: t.doneList.title, tasks: doneListOf(byArea(tasks, areaFilter), now) },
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
          event.currentTarget.querySelector('[data-menu-panel]') === null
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
            {loading ? null : <span className="count">{inbox.length.toLocaleString('de-DE')}</span>}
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
          {loading ? (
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
          {pairs.isError ? (
            <LoadError
              className="sidebar-quiet"
              message={t.blockers.loadFailed}
              retry={() => void pairs.refetch()}
            />
          ) : null}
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
              <DisclosureSection
                key={label}
                variant="sidebar"
                className="sidebar-section"
                title={label}
                count={tasks.length}
              >
                <ul className="task-list">
                  {tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      selected={task.id === selectedId}
                      project={projectsById.get(task.project)}
                    />
                  ))}
                </ul>
              </DisclosureSection>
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
