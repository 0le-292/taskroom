import {
  useContext,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { addDays, daysBetween } from '@/lib/days';
import { formatDayRange, formatShortDate } from '@/lib/format';
import type { Task } from '@/lib/tasks';
import { barSpanOf, weeksRowsOf, type PlannedTask, type TimelineTasks } from '@/lib/timeline';

import { BarEdges } from './BarEdges';
import { BerlinDayContext } from './berlinDay';
import { OpenTaskLink } from './OpenTaskLink';
import { PeriodLine, type TimelineEntry } from './PeriodLine';
import { weekTitle } from './periodText';
import { MANY_WEEKS, type WeeksLayout } from './timelineLayout';
import type { StartPeriodDrag } from './usePeriodDrag';

/** From this width of a day on, its weekday and number fit above it. */
const DAY_LABEL_MIN = 20;
/** From this width on the weekday has three letters. */
const LONG_WEEKDAY_MIN = 36;
/** Below this width only the first day of a week fits above it. */
const WEEK_RANGE_MIN = 15;
/** The heading above carries the year, here it would be cut off. */
const dayAndMonth = (day: string) => formatShortDate(day, day);

/** Where days stand in a track. The header and every row use the same rule, so they cannot drift apart. */
function daysStyle(from: number, to = from): CSSProperties {
  return {
    '--from': from,
    '--to': to,
    '--from-week': Math.floor(from / 7),
    '--to-week': Math.floor(to / 7),
  } as CSSProperties;
}

export function TimelineWeeks({
  shown,
  settled,
  draft,
  heldTask,
  onGrab,
  onPlan,
  onNewTask,
  firstDay,
  layout: { weeks, stacked, narrow, dayWidth },
  phone,
  selected,
  onOpen,
  onGoTo,
}: {
  shown: TimelineTasks;
  /** Without the change being dragged. Rows keep their order until the mouse is released. */
  settled: TimelineTasks;
  /** The new task whose days are being chosen. */
  draft: PlannedTask | undefined;
  heldTask: string | undefined;
  /** Missing on the phone, where nothing can be dragged. */
  onGrab: StartPeriodDrag | undefined;
  onPlan: (event: { clientX: number; clientY: number }) => void;
  onNewTask: () => void;
  firstDay: string;
  layout: WeeksLayout;
  phone: boolean;
  selected: string | undefined;
  onOpen: (id: string) => void;
  onGoTo: (day: string) => void;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  const days = 7 * weeks;
  const todayIndex = daysBetween(firstDay, today);
  const todayShown = todayIndex >= 0 && todayIndex < days;
  const panels = (
    <div className="timeline-panels" aria-hidden="true">
      {Array.from({ length: weeks }, (_, week) => (
        <span key={week} className="timeline-days" style={daysStyle(7 * week, 7 * week + 6)} />
      ))}
      {todayShown ? (
        <span className="timeline-days timeline-today" style={daysStyle(todayIndex)} />
      ) : null}
    </div>
  );

  const planned = new Map(shown.planned.map((entry) => [entry.task.id, entry]));
  const row = (task: Task): ReactNode => {
    const entry: TimelineEntry = planned.get(task.id) ?? { task };
    const open = () => onOpen(task.id);
    return (
      <li
        key={task.id}
        className="timeline-row"
        data-selected={task.id === selected || undefined}
        data-held={task.id === heldTask || undefined}
      >
        <OpenTaskLink
          task={task}
          phone={phone}
          selected={task.id === selected}
          onOpen={open}
          className="timeline-label"
          // Onto a day, like the small areas in the Calendar.
          onPointerDown={
            onGrab && !stacked && !('period' in entry)
              ? (event) => onGrab(event, { kind: 'place', task })
              : undefined
          }
        >
          <span
            className="timeline-title"
            data-done={task.status === 'done' || undefined}
            title={task.title}
          >
            {task.title}
          </span>
          <PeriodLine entry={entry} />
        </OpenTaskLink>
        {'period' in entry ? (
          <div className="timeline-track">
            {stacked ? panels : null}
            <Bar
              entry={entry}
              firstDay={firstDay}
              days={days}
              today={today}
              onOpen={phone ? undefined : open}
              onGrab={onGrab}
              onGoTo={onGoTo}
            />
          </div>
        ) : onGrab ? (
          <div className="timeline-track">
            {stacked ? panels : null}
            <FreeDays
              onPointerDown={(event) => onGrab(event, { kind: 'across', task })}
              onClick={open}
            />
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <div
      className="timeline-weeks"
      data-stacked={stacked || undefined}
      data-narrow={(narrow && !stacked) || undefined}
      style={{ '--weeks': weeks } as CSSProperties}
      data-many={weeks >= MANY_WEEKS || undefined}
    >
      <div className="timeline-week-header" aria-hidden="true">
        <div className="timeline-track" data-header>
          {Array.from({ length: weeks }, (_, week) => {
            const monday = addDays(firstDay, 7 * week);
            return (
              <div
                key={monday}
                data-week={monday}
                className="timeline-days"
                style={daysStyle(7 * week, 7 * week + 6)}
              >
                <strong>
                  {weeks >= MANY_WEEKS ? dayAndMonth(monday) : weekTitle(monday, today)}
                </strong>
                {weeks >= MANY_WEEKS ? null : (
                  <span className="timeline-week-range">
                    {dayWidth >= WEEK_RANGE_MIN
                      ? formatDayRange(monday, addDays(monday, 6), today)
                      : t.timeline.fromDay(dayAndMonth(monday))}
                  </span>
                )}
                {dayWidth >= DAY_LABEL_MIN ? (
                  <span className="timeline-day-labels">
                    {t.timeline.shortWeekdays.map((short, index) => {
                      const day = addDays(monday, index);
                      return (
                        <span
                          key={day}
                          data-day={day}
                          data-weekend={index > 4 || undefined}
                          data-today={day === today || undefined}
                        >
                          {dayWidth >= LONG_WEEKDAY_MIN
                            ? Object.values(t.teps.weekdays)[index]
                            : short}
                          <b>{Number(day.slice(8))}</b>
                        </span>
                      );
                    })}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      <div className="timeline-week-body">
        {stacked ? null : panels}
        {settled.planned.length ? (
          <ul className="timeline-rows">
            {weeksRowsOf(settled.planned, firstDay, days).map(({ task }) => row(task))}
          </ul>
        ) : null}
        {onGrab ? (
          <div className="timeline-row timeline-new">
            <button type="button" className="timeline-label" onClick={onNewTask}>
              <Icon name="plus" />
              {t.timeline.newTask}
            </button>
            <div className="timeline-track">
              {stacked ? panels : null}
              {draft ? (
                <Bar entry={draft} firstDay={firstDay} days={days} today={today} onGoTo={onGoTo} />
              ) : null}
              <FreeDays
                hintHidden={draft !== undefined}
                onPointerDown={(event) => onGrab(event, { kind: 'across' })}
                onClick={onPlan}
              />
            </div>
          </div>
        ) : null}
        {settled.unplanned.length ? (
          <section className="timeline-unplanned">
            <h3>{t.timeline.notScheduled}</h3>
            <ul className="timeline-rows">{settled.unplanned.map(row)}</ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** Days without a bar, to drag across. */
function FreeDays({
  hintHidden = false,
  onPointerDown,
  onClick,
}: {
  hintHidden?: boolean;
  onPointerDown: (event: PointerEvent) => void;
  onClick: (event: MouseEvent) => void;
}): React.JSX.Element {
  return (
    <div
      className="timeline-free"
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      {hintHidden ? null : <span>{t.timeline.dragAcross}</span>}
    </div>
  );
}

function Bar({
  entry: { task, period, tone, endsAfterDue },
  firstDay,
  days,
  today,
  onOpen,
  onGrab,
  onGoTo,
}: {
  entry: PlannedTask;
  firstDay: string;
  days: number;
  today: string;
  onOpen?: (() => void) | undefined;
  onGrab?: StartPeriodDrag | undefined;
  onGoTo: (day: string) => void;
}): React.JSX.Element {
  const span = barSpanOf(period, firstDay, days);
  const grab = { task, days: { starts_on: period.starts_on, ends_on: period.ends_on } };
  // The button of a bar out of view stands at the edge and would cover a flag there.
  const due =
    typeof span === 'object' && task.status === 'open' && task.due_date
      ? daysBetween(firstDay, task.due_date)
      : -1;
  const start = formatShortDate(period.starts_on, today);
  return (
    <>
      {typeof span === 'string' ? (
        <button
          type="button"
          className="timeline-jump"
          data-side={span}
          aria-label={t.timeline.goTo(start)}
          onClick={() => onGoTo(period.starts_on)}
        >
          {span === 'before' ? <Icon name="chevronLeft" /> : null}
          {start}
          {span === 'after' ? <Icon name="chevronRight" /> : null}
        </button>
      ) : (
        <span
          className="timeline-days timeline-bar"
          aria-hidden="true"
          data-bar={task.id}
          data-tone={tone}
          data-cut-start={span.cutStart || undefined}
          data-cut-end={span.cutEnd || undefined}
          style={daysStyle(span.from, span.to)}
          onClick={onOpen}
          onPointerDown={onGrab && ((event) => onGrab(event, { kind: 'move', ...grab }))}
        >
          {onGrab ? <BarEdges span={span} grab={grab} onGrab={onGrab} /> : null}
        </span>
      )}
      {due >= 0 && due < days ? (
        <span
          className="timeline-days timeline-due"
          aria-hidden="true"
          data-late={endsAfterDue || undefined}
          data-on-bar={
            (period.starts_on <= task.due_date && task.due_date <= period.ends_on) || undefined
          }
          style={daysStyle(due)}
        >
          <span>
            <Icon name="flag" />
          </span>
        </span>
      ) : null}
    </>
  );
}
