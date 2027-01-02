import { useContext, useId, type ReactNode } from 'react';

import { t } from '@/i18n/en';
import { addDays } from '@/lib/days';
import { formatDayRange } from '@/lib/format';
import { agendaOf, type TimelineTasks } from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { OpenTaskLink } from './OpenTaskLink';
import { PeriodLine, type TimelineEntry } from './PeriodLine';
import { weekTitle } from './periodText';

export function TimelineAgenda({
  shown,
  phone,
  selected,
  onOpen,
}: {
  shown: TimelineTasks;
  phone: boolean;
  selected: string | undefined;
  onOpen: (id: string) => void;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  const row = (entry: TimelineEntry, monday?: string) => (
    <li key={entry.task.id}>
      <OpenTaskLink
        task={entry.task}
        phone={phone}
        selected={entry.task.id === selected}
        onOpen={() => onOpen(entry.task.id)}
        className="agenda-row"
      >
        <span className="agenda-text">
          <span className="timeline-title">{entry.task.title}</span>
          <PeriodLine entry={entry} withLength />
        </span>
        {'period' in entry && monday ? (
          <span className="agenda-days" aria-hidden="true">
            {t.timeline.weekdayLetters.map((letter, index) => {
              const day = addDays(monday, index);
              const { starts_on, ends_on } = entry.period;
              return (
                <span
                  key={day}
                  data-filled={(starts_on <= day && day <= ends_on) || undefined}
                  data-today={day === today || undefined}
                >
                  {letter}
                </span>
              );
            })}
          </span>
        ) : null}
      </OpenTaskLink>
    </li>
  );
  return (
    <div className="timeline-agenda">
      {agendaOf(shown.planned, today).map(({ monday, planned }) => (
        <AgendaSection
          key={monday}
          title={weekTitle(monday, today)}
          range={formatDayRange(monday, addDays(monday, 6), today)}
        >
          {planned.map((entry) => row(entry, monday))}
        </AgendaSection>
      ))}
      {shown.unplanned.length ? (
        <AgendaSection title={t.timeline.notScheduled}>
          {shown.unplanned.map((task) => row({ task }))}
        </AgendaSection>
      ) : null}
    </div>
  );
}

function AgendaSection({
  title,
  range,
  children,
}: {
  title: string;
  range?: string;
  children: ReactNode;
}): React.JSX.Element {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>
        {title} {range ? <span>{range}</span> : null}
      </h3>
      <ul>{children}</ul>
    </section>
  );
}
