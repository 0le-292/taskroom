import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { ProgressRing } from '@/components/ProgressRing';
import { t } from '@/i18n/en';
import { rowProgress, type ChecklistProgress } from '@/lib/checklist';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { dueLabel } from '@/lib/dueDate';
import { formatDate, formatProgress } from '@/lib/format';
import type { Project, Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { backToInbox } from './taskCommands';
import { TodayMarkButton } from './TodayMarkButton';
import { useTaskActions } from './useTaskActions';

export function TaskRow({
  task,
  selected = false,
  fromProject,
  project,
  showStatus = false,
}: {
  task: Task;
  selected?: boolean;
  fromProject?: string;
  project: Project | undefined;
  showStatus?: boolean;
}): React.JSX.Element {
  const act = useTaskActions();
  const done = task.status === 'done';
  const day = useContext(BerlinDayContext);
  const due = dueLabel(task, new Date(day));
  const { data: progress } = useQuery({
    ...openChecklistsQuery,
    select: (items) => rowProgress(task, items),
  });
  const canReturn = !done && task.availability !== 'available';
  const showPill = showStatus || (fromProject !== undefined && canReturn);
  const showReturnDate =
    !showPill && !done && task.availability === 'snoozed' && task.snooze_date !== '';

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
          {progress ? <ProgressRing progress={progress} /> : <Icon name="circle" />}
        </button>
      )}
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        search={fromProject === undefined ? {} : { fromProject }}
        className="task-row-link"
        aria-current={selected ? 'page' : undefined}
      >
        <span className="task-row-content">
          <span className="task-row-title">{task.title}</span>
          {project && (!done || showStatus) ? (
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
        {progress || due || showPill || showReturnDate ? (
          <span className="task-row-meta">
            {progress ? <span className="task-row-date">{formatProgress(progress)}</span> : null}
            {due ? (
              <time className="task-row-date" data-due={due.kind} dateTime={task.due_date}>
                {due.kind === 'upcoming' ? t.dueDate.upcoming(due.date) : t.dueDate[due.kind]}
              </time>
            ) : null}
            {showPill ? <StatusPill task={task} /> : null}
            {showReturnDate ? (
              <span className="task-row-date">{t.move.until(formatDate(task.snooze_date))}</span>
            ) : null}
          </span>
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

/**
 * `inProgress`: Fortschritt der Checklist, sobald die Task In progress ist. Ersetzt nur „Open“:
 * Waiting und Snoozed sagen, wo die Task gerade liegt (DESIGN.md 8.4).
 */
export function StatusPill({
  task,
  inProgress,
}: {
  task: Task;
  inProgress?: ChecklistProgress | undefined;
}): React.JSX.Element {
  const done = task.status === 'done';
  const availabilityIcon: Record<Task['availability'], IconName> = {
    available: 'circle',
    waiting: 'hourglass',
    snoozed: 'clock',
  };
  const label = done
    ? t.task.done
    : {
        available: inProgress ? t.task.inProgress : t.task.open,
        waiting: t.move.waiting,
        snoozed: t.move.snoozed,
      }[task.availability];
  return (
    <span className="status-pill">
      {inProgress && !done && task.availability === 'available' ? (
        <ProgressRing progress={inProgress} />
      ) : (
        <Icon name={done ? 'circleCheck' : availabilityIcon[task.availability]} />
      )}
      <span>{label}</span>
    </span>
  );
}
