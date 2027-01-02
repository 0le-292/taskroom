import { useContext, type CSSProperties } from 'react';

import { t } from '@/i18n/en';
import { addDays } from '@/lib/days';
import {
  calendarWeeksOf,
  calendarWithDragged,
  type CalendarBar,
  type PlannedTask,
  type TimelineTasks,
} from '@/lib/timeline';

import { BarEdges } from './BarEdges';
import { BerlinDayContext } from './berlinDay';
import { OpenTaskLink } from './OpenTaskLink';
import { periodSentence, usePeriodParts } from './PeriodLine';
import type { StartPeriodDrag } from './usePeriodDrag';

const rowsOf = (bars: readonly CalendarBar[]) => Math.max(0, ...bars.map(({ row }) => row + 1));

export function TimelineCalendar({
  shown,
  settled,
  draft,
  heldTask,
  onGrab,
  onPlan,
  firstMonday,
  phone,
  selected,
  onOpen,
}: {
  shown: TimelineTasks;
  /** Without the change being dragged, so the areas above the days stay where they are. */
  settled: TimelineTasks;
  /** The new task whose days are being chosen. */
  draft: PlannedTask | undefined;
  heldTask: string | undefined;
  /** Missing on the phone, where nothing can be dragged. */
  onGrab: StartPeriodDrag | undefined;
  onPlan: (event: { clientX: number; clientY: number }) => void;
  firstMonday: string;
  phone: boolean;
  selected: string | undefined;
  onOpen: (id: string) => void;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  const settledWeeks = calendarWeeksOf(settled.planned, firstMonday);
  const dragged = draft ?? shown.planned.find(({ task }) => task.id === heldTask);
  const weeks = dragged ? calendarWithDragged(settledWeeks, dragged) : settledWeeks;
  return (
    <>
      {settled.unplanned.length ? (
        <section className="timeline-chips" aria-label={t.timeline.notScheduled}>
          <h3>{t.timeline.notScheduled}</h3>
          <ul>
            {settled.unplanned.map((task) => (
              <li key={task.id} data-held={task.id === heldTask || undefined}>
                <OpenTaskLink
                  task={task}
                  phone={phone}
                  selected={task.id === selected}
                  onOpen={() => onOpen(task.id)}
                  className="timeline-chip-hit"
                  title={task.title}
                  onPointerDown={onGrab && ((event) => onGrab(event, { kind: 'place', task }))}
                >
                  <span className="timeline-chip">{task.title}</span>
                </OpenTaskLink>
              </li>
            ))}
          </ul>
          {onGrab ? <p aria-hidden="true">{t.timeline.dragOnto}</p> : null}
        </section>
      ) : null}
      <div className="timeline-calendar">
        <div className="calendar-weekdays" aria-hidden="true">
          {Object.values(t.teps.weekdays).map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        {weeks.map(({ monday, bars }, week) => (
          <div
            key={monday}
            data-week={monday}
            className="calendar-week"
            // While dragging, a week may need one more row but never gives one up: The days stay below the mouse.
            style={
              {
                '--rows': Math.max(rowsOf(bars), rowsOf(settledWeeks[week]!.bars)),
              } as CSSProperties
            }
          >
            <div
              className="calendar-days"
              aria-hidden="true"
              onPointerDown={onGrab && ((event) => onGrab(event, { kind: 'across' }))}
              onClick={onGrab && onPlan}
            >
              {Array.from({ length: 7 }, (_, index) => {
                const day = addDays(monday, index);
                const number = Number(day.slice(8));
                const named = number === 1 || (week === 0 && index === 0);
                return (
                  <span
                    key={day}
                    data-day={day}
                    data-weekend={index > 4 || undefined}
                    data-today={day === today || undefined}
                  >
                    <b>
                      {number}
                      {named ? (
                        <span className="calendar-month">
                          {t.timeline.shortMonth(t.timeline.months[Number(day.slice(5, 7)) - 1]!)}
                        </span>
                      ) : null}
                    </b>
                  </span>
                );
              })}
            </div>
            <ul className="calendar-bars">
              {bars.map((bar) => (
                <CalendarBarRow
                  key={bar.planned.task.id}
                  bar={bar}
                  // Screen readers hear each task once, in the first week that shows it.
                  repeated={week > 0 && bar.cutStart}
                  phone={phone}
                  selected={bar.planned.task.id === selected}
                  onOpen={onOpen}
                  isDraft={bar.planned === draft}
                  held={bar.planned.task.id === heldTask}
                  onGrab={onGrab}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
      {onGrab ? (
        <p className="timeline-hint" aria-hidden="true">
          {t.timeline.dragEmpty}
        </p>
      ) : null}
    </>
  );
}

function CalendarBarRow({
  bar: { planned, row, ...span },
  isDraft,
  held,
  onGrab,
  repeated,
  phone,
  selected,
  onOpen,
}: {
  bar: CalendarBar;
  /** The new task has no page to open yet. */
  isDraft: boolean;
  held: boolean;
  onGrab: StartPeriodDrag | undefined;
  repeated: boolean;
  phone: boolean;
  selected: boolean;
  onOpen: (id: string) => void;
}): React.JSX.Element {
  const { task, tone, period }: PlannedTask = planned;
  const { from, to, cutStart, cutEnd } = span;
  const sentence = periodSentence(task, usePeriodParts(planned));
  const grab = { task, days: { starts_on: period.starts_on, ends_on: period.ends_on } };
  const look = {
    className: 'calendar-bar',
    'data-bar': task.id,
    'data-tone': tone,
    'data-cut-start': cutStart || undefined,
    'data-cut-end': cutEnd || undefined,
  };
  return (
    <li
      style={{ '--from': from, '--length': to - from + 1, '--row': row } as CSSProperties}
      aria-hidden={repeated || undefined}
      data-held={held || isDraft || undefined}
    >
      {isDraft ? (
        <span {...look}>{task.title}</span>
      ) : (
        <OpenTaskLink
          {...look}
          task={task}
          phone={phone}
          selected={selected}
          onOpen={() => onOpen(task.id)}
          aria-label={sentence}
          title={sentence}
          tabIndex={repeated ? -1 : undefined}
          onPointerDown={onGrab && ((event) => onGrab(event, { kind: 'move', ...grab }))}
        >
          {task.title}
          {onGrab ? <BarEdges span={span} grab={grab} onGrab={onGrab} /> : null}
        </OpenTaskLink>
      )}
    </li>
  );
}
