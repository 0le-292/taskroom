import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useId, useState } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { ProgressBar } from '@/components/ProgressBar';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { t } from '@/i18n/en';
import { projectStepsOf } from '@/lib/blockers';
import {
  allDoneQuery,
  AREAS,
  projectProgressQuery,
  projectsQuery,
  TITLE_MAX_LENGTH,
  type Project,
  type ProjectProgress,
  type Task,
} from '@/lib/tasks';
import { projectViewOf } from '@/lib/workset';

import { AddField } from './AddField';
import { useBlockerContext } from './blockerContext';
import { ProjectActions, ProjectDialog } from './ProjectActions';
import { ProjectBoardContent } from './ProjectBoardContent';
import { projectTarget } from './taskCommands';
import { TaskList } from './TaskList';
import { useBoardUpdates } from './useBoardUpdates';
import { usePhoneLayout } from '@/components/phoneLayout';

function useProjectProgress() {
  // After a failed refresh the last totals stay, like the Tasks next to them.
  return useQuery(projectProgressQuery).data;
}

function ProjectNumbers({
  id,
  open,
  progress,
}: {
  id?: string;
  open: number | undefined;
  progress: ProjectProgress | undefined;
}) {
  return (
    <span id={id} className="project-numbers">
      {open === undefined ? null : (
        <span className="project-open">{t.projects.openCount(open)}</span>
      )}
      {progress?.total ? <span>{t.projects.progress(progress.done, progress.total)}</span> : null}
    </span>
  );
}

function ProjectBlock({
  project,
  steps,
  totals,
  previewSize,
}: {
  project: Project;
  steps: Task[] | undefined;
  totals: ProjectProgress | undefined;
  previewSize: number;
}) {
  const open = totals ? totals.total - totals.done : steps?.length;
  const progress = project.hide_progress ? undefined : totals;
  const more = (open ?? 0) - previewSize;
  const params = { projectId: project.id };
  const numbersId = useId();
  return (
    <li className="colored-block project-row" data-project-color={project.color}>
      <div className="project-block-header">
        <Link
          to="/projects/$projectId"
          params={params}
          className="project-link"
          aria-label={project.name}
          aria-describedby={open === undefined ? undefined : numbersId}
        >
          <ProjectSymbol symbol={project.symbol} />
          <span className="project-heading-text">
            <span className="project-name" title={project.name}>
              {project.name}
            </span>
            <ProjectNumbers id={numbersId} open={open} progress={progress} />
          </span>
        </Link>
        <ProjectActions project={project} />
      </div>
      {progress ? <ProgressBar progress={progress} numberShown /> : null}
      {steps ? (
        <div className="colored-block-card project-preview">
          <TaskList
            tasks={steps.slice(0, previewSize)}
            projectOf={() => project}
            fromProject={project.id}
            preview
            empty={<p className="project-preview-empty">{t.projects.noOpenTasks}</p>}
          />
          {previewSize > 1 && more > 0 ? (
            <Link to="/projects/$projectId" params={params} className="project-preview-more">
              {t.projects.moreTasks(more)}
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function ProjectsView(): React.JSX.Element {
  const projects = useQuery(projectsQuery);
  const { workset, pairs, tasks, blockedBy } = useBlockerContext();
  const progress = useProjectProgress();
  const previewSize = usePhoneLayout() ? 1 : 2;
  useBoardUpdates('projects');
  const [creating, setCreating] = useState(false);

  return (
    <main className="task-view">
      <div className="tool-view-body projects-content">
        <header className="projects-heading">
          <Link to="/" className="icon-button projects-back" aria-label={t.task.back}>
            <Icon name="chevronLeft" />
          </Link>
          <h1>{t.projects.title}</h1>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setCreating(true)}
          >
            {t.projects.create}
          </button>
        </header>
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
            {workset.isPending || pairs.isPending ? (
              <p className="task-view-quiet">{t.inbox.loading}</p>
            ) : null}
            {workset.isError ? (
              <LoadError
                className="task-view-quiet"
                message={t.inbox.loadFailed}
                retry={() => void workset.refetch()}
              />
            ) : null}
            {pairs.isError ? (
              <LoadError
                className="task-view-quiet"
                message={t.blockers.loadFailed}
                retry={() => void pairs.refetch()}
              />
            ) : null}
            {AREAS.map((area) => {
              const inArea = projects.data.filter((project) => project.area === area);
              if (inArea.length === 0) return null;
              const headingId = `projects-${area}`;
              return (
                <section key={area} className="projects-group" aria-labelledby={headingId}>
                  <h2>
                    <span id={headingId}>{t.areaFilter.options[area]}</span>
                    <span className="count">{inArea.length.toLocaleString('de-DE')}</span>
                  </h2>
                  <ul className="tool-view-list projects-grid">
                    {inArea.map((project) => (
                      <ProjectBlock
                        key={project.id}
                        project={project}
                        steps={
                          workset.data && !pairs.isPending
                            ? projectStepsOf(tasks, blockedBy, project.id)
                            : undefined
                        }
                        totals={progress?.find(({ id }) => id === project.id)}
                        previewSize={previewSize}
                      />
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
  const { workset } = useBlockerContext();
  const totals = useProjectProgress()?.find(({ id }) => id === projectId);
  const project = projects.data?.find((item) => item.id === projectId);

  return (
    <main className="task-view project-view" data-project-color={project?.color}>
      <header className="task-topbar project-topbar">
        <Link to="/projects" className="icon-button task-back" aria-label={t.task.back}>
          <Icon name="chevronLeft" />
        </Link>
      </header>
      {projects.isError ? (
        <LoadError
          className="task-view-quiet"
          message={t.inbox.projectsLoadFailed}
          retry={() => void projects.refetch()}
        />
      ) : null}
      {project ? (
        <ProjectBoardContent
          key={projectId}
          project={project}
          heading={
            <ProjectHeading
              project={project}
              totals={totals}
              open={workset.data ? projectViewOf(workset.data, projectId).length : undefined}
            />
          }
          list={<ProjectList project={project} />}
        />
      ) : projects.isError ? null : (
        <p className="task-view-quiet">
          {projects.isPending ? t.inbox.loading : t.projects.notFound}
        </p>
      )}
    </main>
  );
}

function ProjectHeading({
  project,
  totals,
  open,
}: {
  project: Project;
  totals: ProjectProgress | undefined;
  open: number | undefined;
}) {
  const progress = project.hide_progress ? undefined : totals;
  return (
    <div className="project-heading">
      <ProjectSymbol symbol={project.symbol} />
      <div className="project-heading-text">
        <h1 className="project-title">{project.name}</h1>
        <ProjectNumbers open={totals ? totals.total - totals.done : open} progress={progress} />
        {progress ? (
          <span className="project-heading-progress">
            <ProgressBar progress={progress} numberShown />
          </span>
        ) : null}
      </div>
      <ProjectActions project={project} />
    </div>
  );
}

function ProjectList({ project }: { project: Project }): React.JSX.Element {
  const { workset, pairs, tasks, blockedBy } = useBlockerContext();
  return (
    <>
      {workset.isPending || pairs.isPending ? (
        <p className="task-view-quiet">{t.inbox.loading}</p>
      ) : workset.isError ? (
        <LoadError
          className="task-view-quiet"
          message={t.inbox.loadFailed}
          retry={() => void workset.refetch()}
        />
      ) : (
        <TaskList
          className="task-list project-task-list"
          tasks={projectStepsOf(tasks, blockedBy, project.id)}
          projectOf={() => project}
          fromProject={project.id}
          empty={<p className="task-view-quiet">{t.projects.noTasks}</p>}
        />
      )}
      {pairs.isError ? (
        <LoadError
          className="task-view-quiet"
          message={t.blockers.loadFailed}
          retry={() => void pairs.refetch()}
        />
      ) : null}
      <AddField
        target={projectTarget(project.id)}
        label={t.projects.addTask}
        maxLength={TITLE_MAX_LENGTH}
        tooLongText={t.projects.taskTooLong}
      />
      <ProjectDone project={project} />
    </>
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
        <TaskList
          tasks={tasks ?? []}
          projectOf={() => project}
          fromProject={project.id}
          showStatus
        />
      )}
    </DisclosureSection>
  );
}
