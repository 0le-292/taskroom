import { useContext, type CSSProperties } from 'react';

import { t } from '@/i18n/en';
import {
  addDays,
  calendarWeeksOf,
  type CalendarBar,
  type PlannedTask,
  type TimelineTasks,
} from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { OpenTaskLink } from './OpenTaskLink';
import { periodSentence, usePeriodParts } from './PeriodLine';

export function TimelineCalendar({
  shown,
  firstMonday,
  phone,
  selected,
  onOpen,
}: {
  shown: TimelineTasks;
  firstMonday: string;
  phone: boolean;
  selected: string | undefined;
  onOpen: (id: string) => void;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  return (
    <>
      {shown.unplanned.length ? (
        <section className="timeline-chips" aria-label={t.timeline.notScheduled}>
          <h3>{t.timeline.notScheduled}</h3>
          <ul>
            {shown.unplanned.map((task) => (
              <li key={task.id}>
                <OpenTaskLink
                  task={task}
                  phone={phone}
                  selected={task.id === selected}
                  onOpen={() => onOpen(task.id)}
                  className="timeline-chip-hit"
                  title={task.title}
                >
                  <span className="timeline-chip">{task.title}</span>
                </OpenTaskLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="timeline-calendar">
        <div className="calendar-weekdays" aria-hidden="true">
          {Object.values(t.teps.weekdays).map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        {calendarWeeksOf(shown.planned, firstMonday).map(({ monday, bars }, week) => (
          <div
            key={monday}
            className="calendar-week"
            style={{ '--rows': Math.max(0, ...bars.map(({ row }) => row + 1)) } as CSSProperties}
          >
            <div className="calendar-days" aria-hidden="true">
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
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

function CalendarBarRow({
  bar: { planned, from, to, row, cutStart, cutEnd },
  repeated,
  phone,
  selected,
  onOpen,
}: {
  bar: CalendarBar;
  repeated: boolean;
  phone: boolean;
  selected: boolean;
  onOpen: (id: string) => void;
}): React.JSX.Element {
  const { task, tone }: PlannedTask = planned;
  const sentence = periodSentence(task, usePeriodParts(planned));
  return (
    <li
      style={{ '--from': from, '--length': to - from + 1, '--row': row } as CSSProperties}
      aria-hidden={repeated || undefined}
    >
      <OpenTaskLink
        task={task}
        phone={phone}
        selected={selected}
        onOpen={() => onOpen(task.id)}
        className="calendar-bar"
        aria-label={sentence}
        title={sentence}
        tabIndex={repeated ? -1 : undefined}
        data-bar={task.id}
        data-tone={tone}
        data-cut-start={cutStart || undefined}
        data-cut-end={cutEnd || undefined}
      >
        {task.title}
      </OpenTaskLink>
    </li>
  );
}
