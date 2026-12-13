import { Link } from '@tanstack/react-router';

import { Icon, type IconName } from '@/components/Icon';
import { t } from '@/i18n/en';
import type { Project, Task } from '@/lib/tasks';

import { useTaskActions } from './useTaskActions';

export function TaskRow({
  task,
  selected = false,
  fromProject,
  project,
}: {
  task: Task;
  selected?: boolean;
  fromProject?: string;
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
        search={fromProject === undefined ? {} : { fromProject }}
        className={`task-row-link inbox-row-link${fromProject === undefined ? '' : ' project-task-link'}`}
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
        {fromProject !== undefined && task.availability !== 'available' ? (
          <StatusPill task={task} />
        ) : null}
      </Link>
    </li>
  );
}

export function StatusPill({ task }: { task: Task }): React.JSX.Element {
  const done = task.status === 'done';
  const availabilityIcon: Record<Task['availability'], IconName> = {
    available: 'circle',
    waiting: 'hourglass',
    snoozed: 'clock',
  };
  const label = done
    ? t.task.done
    : {
        available: t.task.open,
        waiting: t.move.waiting,
        snoozed: t.move.snoozed,
      }[task.availability];
  return (
    <span className="status-pill" data-status={task.status}>
      <Icon name={done ? 'circleCheck' : availabilityIcon[task.availability]} />
      <span>{label}</span>
    </span>
  );
}
