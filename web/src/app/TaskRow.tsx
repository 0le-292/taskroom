import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { ProgressRing } from '@/components/ProgressRing';
import { t } from '@/i18n/en';
import { isBlocked, blockedLabel, blocksDueLabel } from '@/lib/blockers';
import { pillStateOf, type BoardData, type PillState } from '@/lib/boards';
import { rowProgress, type ChecklistProgress } from '@/lib/checklist';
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
  boards,
  phase,
  onSettled,
  selected = false,
  fromProject,
  project,
  showStatus = false,
}: {
  task: Task;
  boards: BoardData | undefined;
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
  const { data: items = [] } = useQuery(openChecklistsQuery);
  const progress = rowProgress(task, items);
  const state = pillStateOf(task, tasks, blockedBy, items, boards);
  const canReturn = !done && task.availability !== 'available';
  // The ring already shows a checked item, but not a start that comes only from a Board.
  const showPill =
    showStatus ||
    (fromProject !== undefined && (canReturn || blocked)) ||
    (state === 'inProgress' && !progress?.done);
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
            {showPill ? <StatusPill state={state} progress={progress} /> : null}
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

const pills: Record<PillState, { label: string; icon: IconName }> = {
  done: { label: t.task.done, icon: 'circleCheck' },
  blocked: { label: t.blockers.blocked, icon: 'ban' },
  inProgress: { label: t.task.inProgress, icon: 'circleHalf' },
  open: { label: t.task.open, icon: 'circle' },
  waiting: { label: t.move.waiting, icon: 'hourglass' },
  snoozed: { label: t.move.snoozed, icon: 'clock' },
};

export function StatusPill({
  state,
  progress,
}: {
  state: PillState;
  progress: ChecklistProgress | null;
}): React.JSX.Element {
  const { label, icon } = pills[state];
  return (
    <span className="status-pill">
      {state === 'inProgress' && progress ? (
        <ProgressRing progress={progress} />
      ) : (
        <Icon name={icon} />
      )}
      <span>{label}</span>
    </span>
  );
}
