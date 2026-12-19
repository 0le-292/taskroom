import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { PickDateInput } from '@/components/PickDateInput';
import { t } from '@/i18n/en';
import type { DueChoice } from '@/lib/dueDate';
import { berlinToday, formatDate, parsePickedDate, serverTime } from '@/lib/format';
import type { Project, Task } from '@/lib/tasks';

import { saveTaskDueDate } from './taskCommands';

export function TaskDetails({
  task,
  project,
}: {
  task: Task;
  project: Project | undefined;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <section className="task-details">
      <button
        type="button"
        className="menu-item task-details-toggle"
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {t.details.title}
        <Icon name={open ? 'chevronDown' : 'chevronRight'} />
      </button>
      {open ? (
        <div id={panelId}>
          {task.area || project ? (
            <dl className="task-details-assignment">
              {task.area ? (
                <div data-area={task.area}>
                  <dt>{t.details.area}</dt>
                  <dd>
                    <span className="color-dot" aria-hidden="true" />
                    {t.areaFilter.options[task.area]}
                  </dd>
                </div>
              ) : null}
              {project ? (
                <div>
                  <dt>{t.details.project}</dt>
                  <dd>
                    <span
                      className="color-dot"
                      style={{ backgroundColor: `var(--project-${project.color})` }}
                      aria-hidden="true"
                    />
                    {project.name}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          <DueDateMenu task={task} />
        </div>
      ) : null}
    </section>
  );
}

function DueDateMenu({ task }: { task: Task }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const value = task.due_date;
  const valueId = useId();

  return (
    <Menu
      className="due-date-menu"
      align="end"
      panelRole="region"
      preventDismiss={busy}
      triggerClassName="menu-item"
      triggerLabel={t.dueDate.field}
      triggerDescriptionId={valueId}
      trigger={
        <>
          <span>{t.dueDate.field}</span>
          {value ? (
            <time id={valueId} className="due-date-value" dateTime={value}>
              {formatDate(value)}
            </time>
          ) : (
            <span id={valueId} className="due-date-value">
              {t.dueDate.unset}
            </span>
          )}
          <Icon name="chevronDown" />
        </>
      }
    >
      {(close) => (
        <DueDateChoices
          task={task}
          busy={busy}
          onBusyChange={setBusy}
          onSaved={() => close(true)}
        />
      )}
    </Menu>
  );
}

function DueDateChoices({
  task,
  busy,
  onBusyChange,
  onSaved,
}: {
  task: Task;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onSaved: () => void;
}): React.JSX.Element {
  const [pickingDate, setPickingDate] = useState(false);
  const [date, setDate] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(false);
  const hintId = useId();
  const firstDay = useQuery({
    queryKey: ['due-date', 'first-day'],
    queryFn: async ({ signal }) => berlinToday(await serverTime(signal)),
    enabled: pickingDate,
    gcTime: 0,
  });

  async function save(choice: DueChoice): Promise<void> {
    onBusyChange(true);
    setFailed(false);
    const saved = await saveTaskDueDate(task.id, choice);
    onBusyChange(false);
    if (saved) {
      onSaved();
    } else {
      setFailed(true);
      if (pickingDate) void firstDay.refetch();
    }
  }

  return (
    <>
      <button
        type="button"
        className="menu-item"
        disabled={busy}
        onClick={() => void save('today')}
      >
        {t.task.today}
      </button>
      <button
        type="button"
        className="menu-item"
        disabled={busy}
        onClick={() => void save('tomorrow')}
      >
        {t.move.tomorrow}
      </button>
      <button
        type="button"
        className="menu-item"
        aria-expanded={pickingDate}
        disabled={busy}
        onClick={() => setPickingDate((open) => !open)}
      >
        {t.move.pickDate}
      </button>
      {task.due_date ? (
        <button type="button" className="menu-item" disabled={busy} onClick={() => void save('')}>
          {t.dueDate.remove}
        </button>
      ) : null}
      {pickingDate && firstDay.isPending ? <p className="move-note">{t.inbox.loading}</p> : null}
      {pickingDate && firstDay.isError ? (
        <div className="due-date-form" role="alert">
          <p className="move-note">{t.move.dateLoadFailed}</p>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void firstDay.refetch()}
          >
            {t.inbox.retry}
          </button>
        </div>
      ) : null}
      {pickingDate && firstDay.data !== undefined ? (
        <form
          className="due-date-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const picked = parsePickedDate(date);
            if (busy || firstDay.data === undefined) return;
            if (picked === undefined || picked < firstDay.data) {
              setInvalid(true);
              return;
            }
            void save(picked);
          }}
        >
          <PickDateInput
            value={date}
            min={firstDay.data}
            describedBy={hintId}
            invalid={invalid}
            disabled={busy}
            onChange={(value) => {
              setDate(value);
              setInvalid(false);
            }}
          />
          <p id={hintId} className="move-note" role={invalid ? 'alert' : undefined}>
            {invalid
              ? t.move.invalidDate(formatDate(firstDay.data))
              : t.move.earliestDate(formatDate(firstDay.data))}
          </p>
          <button type="submit" className="button button-quiet" disabled={busy}>
            {t.dueDate.save}
          </button>
        </form>
      ) : null}
      {failed ? (
        <p className="move-note" role="alert">
          {t.toast.notSaved}
        </p>
      ) : null}
    </>
  );
}
