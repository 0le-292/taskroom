import { useQuery } from '@tanstack/react-query';
import { useContext, useEffect, useId, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { usePhoneLayout } from '@/components/phoneLayout';
import { PickDateInput } from '@/components/PickDateInput';
import { t } from '@/i18n/en';
import { formatDate, formatShortDate, parsePickedDate } from '@/lib/format';
import type { Task } from '@/lib/tasks';
import {
  addDays,
  daysBetween,
  periodOf,
  timelineOf,
  timelineTasksOf,
  type PeriodDays,
} from '@/lib/timeline';
import { timelineDataQuery } from '@/lib/timelineRecords';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { planTask } from './periodCommands';

type Field = 'starts_on' | 'ends_on';

/** `Start` and `End` in the details, the way to change them without a mouse. On the iPhone only as text. */
export function TaskPeriod({ task }: { task: Task }): React.JSX.Element | null {
  const phone = usePhoneLayout();
  const records = useQuery({ ...timelineDataQuery, staleTime: Infinity });
  const data = records.isSuccess ? records.data : undefined;
  const today = useContext(BerlinDayContext);
  const { tasks, blockedBy } = useBlockerContext();
  const [busy, setBusy] = useState(false);
  const timeline = timelineOf(data, task.project);
  const period = periodOf(data, task);
  const group = useRef<HTMLDivElement>(null);
  const removed = useRef(false);
  const planned = period !== undefined;
  useEffect(() => {
    // The button just pressed is gone. Keep the focus where new days can be added.
    if (!planned && removed.current) group.current?.querySelector('button')?.focus();
    removed.current = false;
  }, [planned]);
  // A done task without days is not part of the timeline.
  if (!timeline || (!period && task.status !== 'open')) return null;

  async function save(days: PeriodDays): Promise<boolean> {
    if (!timeline) return false;
    setBusy(true);
    const saved = await planTask(task, timeline, days);
    setBusy(false);
    return saved;
  }

  const entry = timelineTasksOf(data, tasks, blockedBy, timeline.id).planned.find(
    ({ task: { id } }) => id === task.id,
  );
  const warnings = entry ? (
    <>
      {entry.endsAfterDue ? (
        <p className="task-period-warning">
          {t.timeline.endsAfterDue(formatShortDate(task.due_date, today))}
        </p>
      ) : null}
      {entry.startsBefore ? (
        <p className="task-period-warning">
          {t.timeline.startsBefore.join(entry.startsBefore.title)}
        </p>
      ) : null}
    </>
  ) : null;

  if (phone) {
    return (
      <>
        <dl className="task-details-assignment">
          {period ? (
            <>
              <div>
                <dt>{t.timeline.start}</dt>
                <dd>{formatDate(period.starts_on)}</dd>
              </div>
              <div>
                <dt>{t.timeline.end}</dt>
                <dd>{formatDate(period.ends_on)}</dd>
              </div>
            </>
          ) : (
            <div>
              <dt>{timeline.name}</dt>
              <dd>{t.timeline.noDates}</dd>
            </div>
          )}
        </dl>
        {warnings}
      </>
    );
  }

  const menu = (label: string, value: string, field: Field) => (
    <PeriodMenu
      key={field}
      label={label}
      value={value}
      field={field}
      days={period ?? { starts_on: today, ends_on: today }}
      busy={busy}
      onSave={save}
    />
  );
  if (!period) {
    return (
      <div ref={group} className="task-period" role="group" aria-label={t.timeline.dates}>
        <p className="task-period-empty">
          <span>{timeline.name}</span>
          <span>{t.timeline.noDates}</span>
        </p>
        {menu(t.timeline.add, '', 'starts_on')}
      </div>
    );
  }
  return (
    <div ref={group} role="group" aria-label={t.timeline.dates}>
      {menu(t.timeline.start, formatDate(period.starts_on), 'starts_on')}
      {menu(t.timeline.end, formatDate(period.ends_on), 'ends_on')}
      {warnings}
      <button
        type="button"
        className="button button-quiet task-period-remove"
        disabled={busy}
        onClick={() => {
          removed.current = true;
          void save({ starts_on: '', ends_on: '' });
        }}
      >
        {t.timeline.remove}
      </button>
    </div>
  );
}

function PeriodMenu({
  label,
  value,
  field,
  days,
  busy,
  onSave,
}: {
  label: string;
  /** Empty for the button that adds days. */
  value: string;
  field: Field;
  days: PeriodDays;
  busy: boolean;
  onSave: (days: PeriodDays) => Promise<boolean>;
}): React.JSX.Element {
  const valueId = useId();
  return (
    <Menu
      align="end"
      panelRole="region"
      preventDismiss={busy}
      triggerClassName={value ? 'menu-item due-date-trigger' : 'button button-quiet'}
      triggerLabel={label}
      {...(value && { triggerDescriptionId: valueId })}
      panelLabel={t.timeline.dates}
      trigger={
        value ? (
          <>
            <span>{label}</span>
            <span id={valueId} className="due-date-value">
              {value}
            </span>
            <Icon name="chevronDown" />
          </>
        ) : (
          label
        )
      }
    >
      {(close) => (
        <PeriodForm
          field={field}
          days={days}
          busy={busy}
          onSave={async (next) => {
            if (await onSave(next)) close(true);
          }}
        />
      )}
    </Menu>
  );
}

function PeriodForm({
  field,
  days,
  busy,
  onSave,
}: {
  field: Field;
  days: PeriodDays;
  busy: boolean;
  onSave: (days: PeriodDays) => Promise<void>;
}): React.JSX.Element {
  const hintId = useId();
  const [start, setStart] = useState(formatDate(days.starts_on));
  const [end, setEnd] = useState(formatDate(days.ends_on));
  const [length, setLength] = useState(daysBetween(days.starts_on, days.ends_on));
  const [invalid, setInvalid] = useState(false);
  const starts_on = parsePickedDate(start);
  const ends_on = parsePickedDate(end);

  /** A new start moves the whole period, as dragging its bar does. */
  function changeStart(value: string): void {
    const next = parsePickedDate(value);
    if (next) setEnd(formatDate(addDays(next, length)));
    setStart(value);
    setInvalid(false);
  }
  function changeEnd(value: string): void {
    const next = parsePickedDate(value);
    if (next && starts_on && next >= starts_on) setLength(daysBetween(starts_on, next));
    setEnd(value);
    setInvalid(false);
  }

  return (
    <form
      className="due-date-form task-period-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (!starts_on || !ends_on || ends_on < starts_on) setInvalid(true);
        else void onSave({ starts_on, ends_on });
      }}
    >
      <div className="task-period-field">
        <span aria-hidden>{t.timeline.start}</span>
        <PickDateInput
          label={t.timeline.start}
          calendarLabel={t.timeline.openCalendar(t.timeline.start)}
          first={field === 'starts_on'}
          value={start}
          describedBy={hintId}
          invalid={invalid}
          disabled={busy}
          onChange={changeStart}
        />
      </div>
      <div className="task-period-field">
        <span aria-hidden>{t.timeline.end}</span>
        <PickDateInput
          label={t.timeline.end}
          calendarLabel={t.timeline.openCalendar(t.timeline.end)}
          first={field === 'ends_on'}
          value={end}
          {...(starts_on && { min: starts_on })}
          describedBy={hintId}
          invalid={invalid}
          disabled={busy}
          onChange={changeEnd}
        />
      </div>
      {invalid ? (
        <p id={hintId} className="move-note" role="alert">
          {t.timeline.invalidDates}
        </p>
      ) : null}
      <button type="submit" className="button button-secondary" disabled={busy}>
        {t.timeline.save}
      </button>
    </form>
  );
}
