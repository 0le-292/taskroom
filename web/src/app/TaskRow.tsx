import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { ProgressRing } from '@/components/ProgressRing';
import { t } from '@/i18n/en';
import { isBlocked, blockedLabel, blocksDueLabel } from '@/lib/blockers';
import { isInProgress, rowProgress, type ChecklistProgress } from '@/lib/checklist';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { dueLabel } from '@/lib/dueDate';
import { formatDate, formatProgress } from '@/lib/format';
import { isLeaving, type RowPhase } from '@/lib/listRows';
import type { Project, Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { backToInbox } from './taskCommands';
import { TodayMarkButton } from './TodayMarkButton';
import { useRowMotion } from './useListRows';
import { useTaskActions } from './useTaskActions';

export function TaskRow({
  task,
  phase,
  onSettled,
  selected = false,
  fromProject,
  project,
  showStatus = false,
}: {
  task: Task;
  phase: RowPhase;
  onSettled: () => void;
  selected?: boolean;
  fromProject?: string;
  project: Project | undefined;
  showStatus?: boolean;
}): React.JSX.Element {
  const act = useTaskActions();
  const row = useRowMotion(phase, onSettled);
  const leaving = isLeaving({ task, phase });
  // The row on its way out still shows the task as it was, only checked.
  const completing = phase === 'completing';
  const done = task.status === 'done';
  const day = useContext(BerlinDayContext);
  const { tasks, blockedBy } = useBlockerContext();
  const blocked = isBlocked(task, tasks, blockedBy);
  const reason = blocked && !showStatus ? blockedLabel(task, tasks, blockedBy) : null;
  const blocksDue = blocksDueLabel(task, tasks, blockedBy, new Date(day));
  const due = dueLabel(task, new Date(day));
  const { data: { progress, inProgress } = {} } = useQuery({
    ...openChecklistsQuery,
    select: (items) => {
      const progress = rowProgress(task, items) ?? undefined;
      return { progress, inProgress: isInProgress(task, items) ? progress : undefined };
    },
  });
  const canReturn = !done && task.availability !== 'available';
  const showPill = showStatus || (fromProject !== undefined && (canReturn || blocked));
  const showReturnDate =
    !showPill && !done && task.availability === 'snoozed' && task.snooze_date !== '';

  return (
    <li
      ref={row}
      className={done || completing ? 'task-row task-row-done' : 'task-row'}
      data-selected={selected || undefined}
      inert={leaving}
      aria-hidden={leaving || undefined}
    >
      {done || completing ? (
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
          {reason ? (
            <span className="task-row-project">
              <span className="task-row-title" title={reason.title}>
                {t.blockers.reason(reason.title)}
              </span>
              {reason.more ? (
                <span className="task-row-date">{t.blockers.more(reason.more)}</span>
              ) : null}
            </span>
          ) : null}
        </span>
        {progress || due || blocksDue || showPill || showReturnDate ? (
          <span className="task-row-meta">
            {progress ? <span className="task-row-date">{formatProgress(progress)}</span> : null}
            {due ? (
              <time className="task-row-date" data-due={due.kind} dateTime={task.due_date}>
                {due.kind === 'upcoming' ? t.dueDate.upcoming(due.date) : t.dueDate[due.kind]}
              </time>
            ) : null}
            {blocksDue ? (
              <span className="task-row-date" data-due={blocksDue.kind}>
                {t.blockers.due(blocksDue.count, blocksDue.kind)}
              </span>
            ) : null}
            {showPill ? <StatusPill task={task} blocked={blocked} inProgress={inProgress} /> : null}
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
      ) : blocked ? (
        <span className="task-row-slot" aria-hidden="true" />
      ) : (
        <TodayMarkButton task={task} blocked={false} iconOnly />
      )}
    </li>
  );
}

type PillState = 'done' | 'blocked' | 'inProgress' | 'open' | 'waiting' | 'snoozed';

const pills: Record<PillState, { label: string; icon: IconName }> = {
  done: { label: t.task.done, icon: 'circleCheck' },
  blocked: { label: t.blockers.blocked, icon: 'ban' },
  inProgress: { label: t.task.inProgress, icon: 'circle' },
  open: { label: t.task.open, icon: 'circle' },
  waiting: { label: t.move.waiting, icon: 'hourglass' },
  snoozed: { label: t.move.snoozed, icon: 'clock' },
};

function pillState(task: Task, blocked: boolean, inProgress: boolean): PillState {
  if (task.status === 'done') return 'done';
  if (task.availability !== 'available') return task.availability;
  if (blocked) return 'blocked';
  return inProgress ? 'inProgress' : 'open';
}

/**
 * `inProgress`: Fortschritt der Checklist, sobald die Task In progress ist; ersetzt nur „Open“. `blocked`
 * ersetzt beides. Waiting und Snoozed gehen vor, sie sagen, wo die Task gerade liegt (DESIGN.md 8.4).
 */
export function StatusPill({
  task,
  blocked,
  inProgress,
}: {
  task: Task;
  blocked: boolean;
  inProgress?: ChecklistProgress | undefined;
}): React.JSX.Element {
  const state = pillState(task, blocked, inProgress !== undefined);
  const { label, icon } = pills[state];
  return (
    <span className="status-pill">
      {state === 'inProgress' && inProgress ? (
        <ProgressRing progress={inProgress} />
      ) : (
        <Icon name={icon} />
      )}
      <span>{label}</span>
    </span>
  );
}
