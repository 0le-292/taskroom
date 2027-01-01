import { useContext, type CSSProperties, type ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { formatDayRange, formatShortDate } from '@/lib/format';
import {
  addDays,
  barSpanOf,
  daysBetween,
  weeksRowsOf,
  type PlannedTask,
  type TimelineTasks,
} from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { OpenTaskLink } from './OpenTaskLink';
import { PeriodLine, type TimelineEntry } from './PeriodLine';
import { weekTitle } from './periodText';

/** From this width of a day on, its weekday and number fit above it. */
const DAY_LABEL_MIN = 20;
/** From this width on the weekday has three letters. */
const LONG_WEEKDAY_MIN = 36;
/** Below this width only the first day of a week fits above it. */
const WEEK_RANGE_MIN = 15;
/** So many weeks are named by their first day alone. */
export const MANY_WEEKS = 12;

/** Where days stand in a track. The header and every row use the same rule, so they cannot drift apart. */
function daysStyle(from: number, to = from): CSSProperties {
  return {
    '--from': from,
    '--to': to,
    '--from-week': Math.floor(from / 7),
    '--to-week': Math.floor(to / 7),
  } as CSSProperties;
}

export interface WeeksLayout {
  weeks: number;
  /** Without a column for the titles: They stand above each track. */
  stacked: boolean;
  narrow: boolean;
  /** Width of one day in pixels. */
  dayWidth: number;
}

export function TimelineWeeks({
  shown,
  firstDay,
  layout: { weeks, stacked, narrow, dayWidth },
  phone,
  selected,
  onOpen,
  onGoTo,
}: {
  shown: TimelineTasks;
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

  const row = (entry: TimelineEntry): ReactNode => (
    <li
      key={entry.task.id}
      className="timeline-row"
      data-selected={entry.task.id === selected || undefined}
    >
      <OpenTaskLink
        task={entry.task}
        phone={phone}
        selected={entry.task.id === selected}
        onOpen={() => onOpen(entry.task.id)}
        className="timeline-label"
      >
        <span
          className="timeline-title"
          data-done={entry.task.status === 'done' || undefined}
          title={entry.task.title}
        >
          {entry.task.title}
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
            onOpen={phone ? undefined : () => onOpen(entry.task.id)}
            onGoTo={onGoTo}
          />
        </div>
      ) : null}
    </li>
  );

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
              <div key={monday} className="timeline-days" style={daysStyle(7 * week, 7 * week + 6)}>
                <strong>
                  {weeks >= MANY_WEEKS ? formatShortDate(monday, monday) : weekTitle(monday, today)}
                </strong>
                {weeks >= MANY_WEEKS ? null : (
                  <span className="timeline-week-range">
                    {dayWidth >= WEEK_RANGE_MIN
                      ? formatDayRange(monday, addDays(monday, 6), today)
                      : t.timeline.fromDay(formatShortDate(monday, monday))}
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
        {shown.planned.length ? (
          <ul className="timeline-rows">{weeksRowsOf(shown.planned, firstDay, days).map(row)}</ul>
        ) : null}
        {shown.unplanned.length ? (
          <section className="timeline-unplanned">
            <h3>{t.timeline.notScheduled}</h3>
            <ul className="timeline-rows">{shown.unplanned.map((task) => row({ task }))}</ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Bar({
  entry: { task, period, tone, endsAfterDue },
  firstDay,
  days,
  today,
  onOpen,
  onGoTo,
}: {
  entry: PlannedTask;
  firstDay: string;
  days: number;
  today: string;
  onOpen: (() => void) | undefined;
  onGoTo: (day: string) => void;
}): React.JSX.Element {
  const span = barSpanOf(period, firstDay, days);
  const due = task.status === 'open' && task.due_date ? daysBetween(firstDay, task.due_date) : -1;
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
        />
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
