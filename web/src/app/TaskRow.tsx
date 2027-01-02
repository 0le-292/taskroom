import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';
import { isBlocked, blockedLabel, blocksDueLabel } from '@/lib/blockers';
import { pillStateOf, type BoardData, type PillState } from '@/lib/boards';
import { rowProgress } from '@/lib/checklist';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { formatShortDate } from '@/lib/format';
import { isLeaving, type RowPhase } from '@/lib/listRows';
import type { Project, Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { dueText } from './dueText';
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
  preview = false,
}: {
  task: Task;
  boards: BoardData | undefined;
  phase: RowPhase;
  onSettled: () => void;
  selected?: boolean;
  fromProject?: string;
  project: Project | undefined;
  showStatus?: boolean;
  preview?: boolean;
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
  const reason =
    blocked && !done && task.availability === 'available'
      ? blockedLabel(task, tasks, blockedBy)
      : null;
  const blocksDue = preview ? null : blocksDueLabel(task, tasks, blockedBy, new Date(day));
  const due = dueText(task, new Date(day));
  const { data: items = [] } = useQuery(openChecklistsQuery);
  const progress = rowProgress(task, items);
  const state = pillStateOf(task, tasks, blockedBy, items, boards);
  const canReturn = !done && task.availability !== 'available';
  const inProject = fromProject !== undefined;
  const startedByBoard = state === 'inProgress' && !progress?.done;
  const status =
    !due && (preview ? state !== 'open' : (showStatus || inProject) && (canReturn || done))
      ? pills[state].label
      : null;
  const showReturnDate =
    !inProject && !done && task.availability === 'snoozed' && task.snooze_date !== '';
  const area = !task.project && task.area ? t.areaFilter.options[task.area] : null;
  const hasDates = Boolean(due ?? status ?? blocksDue);
  const hasIndicators = Boolean(progress) || startedByBoard;
  const hasMeta = Boolean(project ?? area ?? progress) || startedByBoard || hasDates;
  const inProgress = (
    <span className="row-progress" role="img" aria-label={t.task.inProgress}>
      <Icon name="circleHalf" />
      {inProject ? <span className="row-detail">{t.task.inProgress}</span> : null}
    </span>
  );
  const indicators = (
    <>
      {progress ? (
        <span className="row-progress">
          <ProgressBar progress={progress} />
          {inProject ? (
            <span className="row-detail" aria-hidden="true">
              {t.checklist.progress(progress.done, progress.total)}
            </span>
          ) : null}
        </span>
      ) : null}
      {startedByBoard ? inProgress : null}
    </>
  );
  const dates = (
    <>
      {due ? (
        <time className="task-row-date" data-due={due.kind} dateTime={task.due_date}>
          {due.text}
        </time>
      ) : null}
      {status && preview && state === 'inProgress' ? (
        inProgress
      ) : status ? (
        <span className="task-row-date">{status}</span>
      ) : null}
      {blocksDue ? (
        <span className="task-row-date" data-due={blocksDue.kind}>
          {t.blockers.due(blocksDue.count, blocksDue.kind)}
        </span>
      ) : null}
    </>
  );

  return (
    <li
      ref={row}
      className={done || completing ? 'task-row task-row-done' : 'task-row'}
      data-project-color={project?.color}
      data-selected={selected || undefined}
      inert={leaving}
      aria-hidden={leaving || undefined}
    >
      {done || completing ? (
        <span className="task-check" aria-hidden="true">
          <TaskCheck done />
        </span>
      ) : (
        <button
          type="button"
          className="task-check"
          aria-label={t.task.completeTask(task.title)}
          onClick={() => act(task, 'complete')}
        >
          <TaskCheck done={false} />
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
          <span className="task-row-title" title={task.title}>
            {task.title}
          </span>
          {preview ? null : inProject ? (
            hasIndicators ? (
              <span className="project-row-indicators">{indicators}</span>
            ) : null
          ) : hasMeta ? (
            <span className="task-row-meta">
              <span className="row-info">
                {project ? (
                  <span className="task-row-project" title={project.name}>
                    <ProjectSymbol symbol={project.symbol} />
                    <span className="task-row-title">{project.name}</span>
                  </span>
                ) : area ? (
                  <span className="task-row-area task-row-title">{area}</span>
                ) : null}
                {indicators}
              </span>
              {hasDates ? <span className="row-dates">{dates}</span> : null}
            </span>
          ) : null}
          {showReturnDate ? (
            <span className="task-row-date">
              {t.move.until(formatShortDate(task.snooze_date, day))}
            </span>
          ) : null}
          {reason && !preview ? (
            <span className="row-reason">
              <span className="task-row-title" title={reason.title}>
                {t.blockers.reason(reason.title)}
              </span>
              {reason.more ? (
                <span className="task-row-date">{t.blockers.more(reason.more)}</span>
              ) : null}
            </span>
          ) : null}
        </span>
        {inProject && hasDates ? <span className="row-dates">{dates}</span> : null}
      </Link>
      {preview ? null : canReturn ? (
        <button
          type="button"
          className="icon-button back-to-inbox"
          aria-label={t.move.backToInbox}
          title={t.move.backToInbox}
          onClick={() => void backToInbox(task.id)}
        >
          <Icon name="undo2" />
        </button>
      ) : blocked || done ? (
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

export function StatusPill({ state }: { state: PillState }): React.JSX.Element {
  const { label, icon } = pills[state];
  return (
    <span className="status-pill">
      <Icon name={icon} />
      <span>{label}</span>
    </span>
  );
}
