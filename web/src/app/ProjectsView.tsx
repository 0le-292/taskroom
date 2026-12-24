import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import { projectStepsOf } from '@/lib/blockers';
import {
  allDoneQuery,
  AREAS,
  projectsQuery,
  TITLE_MAX_LENGTH,
  worksetQuery,
  type Project,
} from '@/lib/tasks';
import { projectViewOf } from '@/lib/workset';

import { AddField } from './AddField';
import { useBlockerContext } from './blockerContext';
import { ProjectActions, ProjectDialog } from './ProjectActions';
import { projectTarget } from './taskCommands';
import { TaskRow } from './TaskRow';

export function ProjectsView(): React.JSX.Element {
  const projects = useQuery(projectsQuery);
  const workset = useQuery(worksetQuery);
  const [creating, setCreating] = useState(false);

  return (
    <main className="task-view">
      <header className="task-topbar">
        <Link to="/" className="icon-button" aria-label={t.task.back}>
          <Icon name="chevronLeft" />
        </Link>
      </header>
      <div className="tool-view-body">
        <div className="projects-heading">
          <h1>{t.projects.title}</h1>
          <button
            type="button"
            className="button project-secondary"
            onClick={() => setCreating(true)}
          >
            {t.projects.create}
          </button>
        </div>
        {projects.isPending ? (
          <p className="task-view-quiet">{t.inbox.loading}</p>
        ) : projects.isError ? (
          <LoadError
            className="task-view-quiet"
            message={t.inbox.projectsLoadFailed}
            retry={() => void projects.refetch()}
          />
        ) : projects.data.length === 0 ? (
          <p className="task-view-quiet">{t.projects.empty}</p>
        ) : (
          <>
            {workset.isPending ? <p className="task-view-quiet">{t.inbox.loading}</p> : null}
            {workset.isError ? (
              <LoadError
                className="task-view-quiet"
                message={t.inbox.loadFailed}
                retry={() => void workset.refetch()}
              />
            ) : null}
            {AREAS.map((area) => {
              const inArea = projects.data.filter((project) => project.area === area);
              if (inArea.length === 0) return null;
              const headingId = `projects-${area}`;
              return (
                <section key={area} className="projects-group" aria-labelledby={headingId}>
                  <h2 id={headingId}>{t.areaFilter.options[area]}</h2>
                  <ul className="tool-view-list">
                    {inArea.map((project) => (
                      <li key={project.id} className="project-row">
                        <Link
                          to="/projects/$projectId"
                          params={{ projectId: project.id }}
                          className="project-link"
                        >
                          <span
                            className="color-dot"
                            style={{ backgroundColor: `var(--project-${project.color})` }}
                            aria-hidden="true"
                          />
                          <span className="task-row-title">{project.name}</span>
                          {workset.data ? (
                            <span className="count">
                              {projectViewOf(workset.data, project.id).length.toLocaleString(
                                'de-DE',
                              )}
                            </span>
                          ) : null}
                        </Link>
                        <ProjectActions project={project} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </>
        )}
      </div>
      {creating ? (
        <ProjectDialog change={{ type: 'create' }} onClose={() => setCreating(false)} />
      ) : null}
    </main>
  );
}

export function ProjectView(): React.JSX.Element {
  const { projectId } = useParams({ from: '/app/projects/$projectId' });
  const projects = useQuery(projectsQuery);
  const { workset, pairs, tasks: worksetTasks, blockedBy } = useBlockerContext();
  const project = projects.data?.find((item) => item.id === projectId);
  const tasks = projectStepsOf(worksetTasks, blockedBy, projectId);

  return (
    <main className="task-view">
      <header className="task-topbar project-topbar">
        <Link to="/projects" className="icon-button task-back" aria-label={t.task.back}>
          <Icon name="chevronLeft" />
        </Link>
        {project ? (
          <div className="task-breadcrumb" data-area={project.area}>
            <span className="color-dot" aria-hidden="true" />
            <span>{t.areaFilter.options[project.area]}</span>
          </div>
        ) : null}
      </header>
      <div className="tool-view-body">
        {projects.isPending ? (
          <p className="task-view-quiet">{t.inbox.loading}</p>
        ) : projects.isError ? (
          <LoadError
            className="task-view-quiet"
            message={t.inbox.projectsLoadFailed}
            retry={() => void projects.refetch()}
          />
        ) : project === undefined ? (
          <p className="task-view-quiet">{t.projects.notFound}</p>
        ) : (
          <>
            <h1 className="project-title">{project.name}</h1>
            {workset.isPending || pairs.isPending ? (
              <p className="task-view-quiet">{t.inbox.loading}</p>
            ) : workset.isError ? (
              <LoadError
                className="task-view-quiet"
                message={t.inbox.loadFailed}
                retry={() => void workset.refetch()}
              />
            ) : tasks.length === 0 ? (
              <p className="task-view-quiet">{t.projects.noTasks}</p>
            ) : (
              <ul className="task-list project-task-list">
                {tasks.map((task) => (
                  <TaskRow key={task.id} task={task} project={project} fromProject={projectId} />
                ))}
              </ul>
            )}
            {pairs.isError ? (
              <LoadError
                className="task-view-quiet"
                message={t.blockers.loadFailed}
                retry={() => void pairs.refetch()}
              />
            ) : null}
            <AddField
              key={projectId}
              target={projectTarget(projectId)}
              label={t.projects.addTask}
              maxLength={TITLE_MAX_LENGTH}
              tooLongText={t.projects.taskTooLong}
            />
            <ProjectDone key={'done-' + projectId} project={project} />
          </>
        )}
      </div>
    </main>
  );
}

/** Done mit allen erledigten Tasks des Project. Leere Gruppen gibt es nicht, wie in der Sidebar. */
function ProjectDone({ project }: { project: Project }): React.JSX.Element | null {
  const done = useQuery(allDoneQuery);
  const tasks = done.data?.filter((task) => task.project === project.id);
  // `Try again` starts from pending: the group must stay, or it would close under the user's hand.
  const retrying = done.isPending && done.errorUpdateCount > 0;
  if (!done.isError && !retrying && !tasks?.length) return null;
  return (
    <DisclosureSection
      variant="sidebar"
      className="sidebar-groups"
      title={t.doneList.title}
      count={tasks?.length}
    >
      {retrying ? (
        <p className="task-view-quiet">{t.inbox.loading}</p>
      ) : done.isError ? (
        <LoadError
          className="task-view-quiet"
          message={t.projects.doneLoadFailed}
          retry={() => void done.refetch()}
        />
      ) : (
        <ul className="task-list">
          {tasks?.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              project={project}
              fromProject={project.id}
              showStatus
            />
          ))}
        </ul>
      )}
    </DisclosureSection>
  );
}
