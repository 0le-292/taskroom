import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import { AREAS, projectsQuery, worksetQuery } from '@/lib/tasks';
import { projectViewOf } from '@/lib/workset';

import { ProjectActions, ProjectDialog } from './ProjectActions';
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
  const workset = useQuery(worksetQuery);
  const project = projects.data?.find((item) => item.id === projectId);
  const tasks = projectViewOf(workset.data ?? [], projectId);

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
            <h1 className="trash-title project-title">{project.name}</h1>
            {workset.isPending ? (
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
          </>
        )}
      </div>
    </main>
  );
}
