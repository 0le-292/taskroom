import { Link } from '@tanstack/react-router';
import { useContext } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { blockedLabel } from '@/lib/blockers';
import { rowProgress, type ChecklistItem } from '@/lib/checklist';
import { dueLabel } from '@/lib/dueDate';
import { formatProgress } from '@/lib/format';
import type { Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';

export function BoardCard({
  task,
  checklists,
  hasWaitingColumn,
}: {
  task: Task;
  checklists: readonly ChecklistItem[];
  hasWaitingColumn: boolean;
}): React.JSX.Element {
  const day = useContext(BerlinDayContext);
  const { tasks, blockedBy } = useBlockerContext();
  const blocked = blockedLabel(task, tasks, blockedBy);
  const progress = rowProgress(task, checklists);
  const due = dueLabel(task, new Date(day));
  const open = task.status === 'open';
  const waiting = open && task.availability === 'waiting' && !hasWaitingColumn;
  const snoozed = open && task.availability === 'snoozed' && task.snooze_date !== '';

  return (
    <li className="board-card" data-blocked={!!blocked || undefined} data-done={!open || undefined}>
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        search={{ fromProject: task.project }}
        className="board-card-link"
      >
        <span className="board-card-title">{task.title}</span>
        {blocked ? (
          <span className="board-card-meta board-card-blocked">
            <Icon name="ban" />
            <span className="board-card-blocker" title={blocked.title}>
              {t.blockers.reason(blocked.title)}
            </span>
            {blocked.more ? <span>{t.blockers.more(blocked.more)}</span> : null}
          </span>
        ) : null}
        {progress || due || waiting || snoozed ? (
          <span className="board-card-meta">
            {progress ? (
              <span>
                <Icon name="list" />
                {formatProgress(progress)}
              </span>
            ) : null}
            {due ? (
              <time data-due={due.kind} dateTime={task.due_date}>
                {due.kind === 'upcoming' ? t.dueDate.upcoming(due.date) : t.dueDate[due.kind]}
              </time>
            ) : null}
            {waiting ? (
              <span>
                <Icon name="hourglass" />
                {t.move.waiting}
              </span>
            ) : null}
            {snoozed ? (
              <span>
                <Icon name="clock" />
                <time dateTime={task.snooze_date}>
                  {t.boards.snoozedUntil(
                    `${task.snooze_date.slice(8)}.${task.snooze_date.slice(5, 7)}.`,
                  )}
                </time>
              </span>
            ) : null}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
