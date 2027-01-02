import { Fragment, useContext } from 'react';

import { t } from '@/i18n/en';
import { blockedLabel } from '@/lib/blockers';
import { formatDayRange, formatShortDate } from '@/lib/format';
import type { Task } from '@/lib/tasks';
import type { PlannedTask } from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { periodWithLength } from './periodText';

interface Part {
  text: string;
  /** The title of a blocker with the words around it. Only the title is shortened. */
  title?: string;
  after?: string;
  warning?: boolean;
}

/** A row of the timeline: a planned task, or one that is not scheduled yet. */
export type TimelineEntry = PlannedTask | { task: Task };

/**
 * What stands below the title of a task (DESIGN.md 8.8): its days, then due date, blocker and state, with a warning
 * in place of the part it concerns.
 */
export function usePeriodParts(entry: TimelineEntry, withLength = false): Part[] {
  const today = useContext(BerlinDayContext);
  const { tasks, blockedBy } = useBlockerContext();
  const { task } = entry;
  const planned = 'period' in entry ? entry : undefined;
  const open = task.status === 'open';
  const parts: Part[] = [];

  if (planned) {
    const { period } = planned;
    parts.push({
      text: withLength
        ? periodWithLength(period, today)
        : formatDayRange(period.starts_on, period.ends_on, today),
    });
  }
  if (open && task.due_date) {
    const date = formatShortDate(task.due_date, today);
    parts.push(
      planned?.endsAfterDue
        ? { text: t.timeline.endsAfterDue(date), warning: true }
        : { text: t.timeline.due(date) },
    );
  }
  // Also while Waiting or Snoozed: most tasks planned ahead are, and what has to come first matters here.
  const blocked = blockedLabel({ ...task, availability: 'available' }, tasks, blockedBy);
  if (planned?.startsBefore) {
    const [text, after] = t.timeline.startsBefore;
    parts.push({ text, title: planned.startsBefore.title, after, warning: true });
  } else if (blocked) {
    const [text, after] = t.timeline.after;
    const more = blocked.more ? ' ' + t.blockers.more(blocked.more) : '';
    parts.push({ text, title: blocked.title, after: after + more });
  }
  if (!open) parts.push({ text: t.task.done });
  else if (task.availability === 'snoozed') parts.push({ text: t.move.snoozed });
  else if (task.availability === 'waiting') parts.push({ text: t.move.waiting });
  return parts;
}

/** The same as one sentence, for screen readers. */
export function periodSentence(task: Task, parts: readonly Part[]): string {
  return [
    task.title,
    ...parts.map(({ text, title = '', after = '' }) => text + title + after),
  ].join(', ');
}

export function PeriodLine({
  entry,
  withLength = false,
}: {
  entry: TimelineEntry;
  withLength?: boolean;
}): React.JSX.Element | null {
  const parts = usePeriodParts(entry, withLength);
  if (!parts.length) return null;
  return (
    <span className="timeline-status">
      {parts.map(({ text, title, after, warning }, index) => (
        <Fragment key={text}>
          <span
            className={title === undefined ? undefined : 'timeline-status-blocker'}
            data-warning={warning}
            title={title}
          >
            {title === undefined ? (
              text
            ) : (
              <>
                <span>{text}</span>
                <span className="timeline-status-title">{title}</span>
                <span>{after}</span>
              </>
            )}
            {index < parts.length - 1 ? (
              <span className="timeline-status-separator"> {t.timeline.separator}</span>
            ) : null}
          </span>{' '}
        </Fragment>
      ))}
    </span>
  );
}
