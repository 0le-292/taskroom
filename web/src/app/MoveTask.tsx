import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { DialogShell } from '@/components/DialogShell';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { berlinTomorrow, formatDate } from '@/lib/format';
import type { AssignTarget, PickedDate, SnoozeChoice } from '@/lib/taskActions';
import { AREAS, projectsQuery, type Task } from '@/lib/tasks';

import { assignTask, moveTask } from './taskCommands';
import { useInboxExit } from './useTaskActions';

export function MoveButton({ task }: { task: Task }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span>{t.move.title}</span>
        <Icon name="chevronDown" />
      </button>
      {open ? <MoveDialog task={task} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

async function firstSnoozeDay(signal: AbortSignal): Promise<string> {
  const response = await fetch('/api/health', { cache: 'no-store', signal });
  const header = response.headers.get('Date');
  const now = header === null ? Number.NaN : Date.parse(header);
  if (!response.ok || Number.isNaN(now)) {
    throw new Error('Server time unavailable');
  }
  return berlinTomorrow(new Date(now));
}

function parsePickedDate(text: string): PickedDate | undefined {
  const value = text.trim();
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return undefined;
  const iso = `${value.slice(6)}-${value.slice(3, 5)}-${value.slice(0, 2)}` as PickedDate;
  const date = new Date(iso);
  if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso) {
    return iso;
  }
  return undefined;
}

function MoveDialog({ task, onClose }: { task: Task; onClose: () => void }): React.JSX.Element {
  const titleId = useId();
  const dateHintId = useId();
  const projects = useQuery(projectsQuery);
  const prepareInboxExit = useInboxExit();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [assignmentDraft, setAssignmentDraft] = useState<string>();
  const [pickingDate, setPickingDate] = useState(false);
  const [date, setDate] = useState('');
  const [invalidDate, setInvalidDate] = useState(false);
  const firstDay = useQuery({
    queryKey: ['snooze', 'first-day'],
    queryFn: ({ signal }) => firstSnoozeDay(signal),
    enabled: pickingDate,
    gcTime: 0,
  });
  const selectedProject = projects.data?.find((project) => project.id === task.project);
  const assignment = assignmentDraft ?? selectedProject?.id ?? task.area;
  const pickedDate = parsePickedDate(date);

  function chooseDate(value: string): void {
    setDate(value);
    setInvalidDate(false);
  }

  async function save(change: () => Promise<boolean>, afterSave?: () => void): Promise<void> {
    setBusy(true);
    setFailed(false);
    if (await change()) {
      onClose();
      afterSave?.();
    } else {
      setFailed(true);
      setBusy(false);
      if (pickingDate) {
        void firstDay.refetch();
      }
    }
  }

  function assign(value: string): void {
    setAssignmentDraft(value);
    const area = AREAS.find((option) => option === value);
    const project = projects.data?.find((option) => option.id === value);
    const target: AssignTarget = project ? { project } : area ? { area } : 'none';
    void save(() => assignTask(task.id, target));
  }

  function move(choice: 'waiting' | SnoozeChoice): void {
    setAssignmentDraft(undefined);
    const exitInbox = prepareInboxExit(task);
    void save(() => moveTask(task.id, choice), exitInbox);
  }

  return (
    <DialogShell
      title={t.move.title}
      titleId={titleId}
      testid="move-dialog"
      scrimClassName="move-scrim"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <button
        type="button"
        className="button button-quiet move-close"
        onClick={onClose}
        disabled={busy}
      >
        {t.move.close}
      </button>
      <label className="field">
        <span className="field-label">{t.move.assignment}</span>
        <select
          className="input"
          value={assignment}
          disabled={busy}
          onChange={(event) => assign(event.target.value)}
        >
          <option value="">{t.move.unassigned}</option>
          {AREAS.map((area) => (
            <optgroup key={area} label={t.areaFilter.options[area]}>
              <option value={area}>{t.move.areaOnly(t.areaFilter.options[area])}</option>
              {projects.data
                ?.filter((project) => project.area === area)
                .map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {projects.isPending ? <p className="move-note">{t.inbox.loading}</p> : null}
      {projects.isError ? (
        <div className="move-note" role="alert">
          <p>{t.inbox.projectsLoadFailed}</p>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void projects.refetch()}
          >
            {t.inbox.retry}
          </button>
        </div>
      ) : null}
      {task.project !== '' && task.area !== '' ? (
        <button
          type="button"
          className="button button-quiet"
          onClick={() => assign(task.area)}
          disabled={busy}
        >
          {t.move.removeProject}
        </button>
      ) : null}
      {task.availability === 'available' ? (
        <>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => move('waiting')}
            disabled={busy}
          >
            {t.move.waiting}
          </button>
          <div className="move-snooze" role="group" aria-label={t.move.snooze}>
            <h3 className="field-label">{t.move.snooze}</h3>
            <div className="move-choices">
              <button
                type="button"
                className="button button-quiet"
                disabled={busy}
                onClick={() => move('tomorrow')}
              >
                {t.move.tomorrow}
              </button>
              <button
                type="button"
                className="button button-quiet"
                disabled={busy}
                onClick={() => move('next_week')}
              >
                {t.move.nextWeek}
              </button>
              <button
                type="button"
                className="button button-quiet"
                disabled={busy}
                aria-expanded={pickingDate}
                onClick={() => setPickingDate((open) => !open)}
              >
                {t.move.pickDate}
              </button>
            </div>
            {pickingDate && firstDay.isPending ? (
              <p className="move-note">{t.inbox.loading}</p>
            ) : null}
            {pickingDate && firstDay.isError ? (
              <div role="alert">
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
                className="move-snooze"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (firstDay.data === undefined || busy) return;
                  if (pickedDate === undefined || pickedDate < firstDay.data) {
                    setInvalidDate(true);
                    return;
                  }
                  move(pickedDate);
                }}
              >
                <div className="move-date">
                  <input
                    className="input"
                    type="text"
                    aria-label={t.move.pickDate}
                    aria-describedby={dateHintId}
                    aria-invalid={invalidDate}
                    placeholder={t.move.datePlaceholder}
                    value={date}
                    disabled={busy}
                    onChange={(event) => chooseDate(event.target.value)}
                  />
                  <span className="button button-quiet move-calendar">
                    <Icon name="calendar" />
                    <input
                      type="date"
                      aria-label={t.move.calendar}
                      min={firstDay.data}
                      value={pickedDate ?? ''}
                      disabled={busy}
                      onChange={(event) => {
                        const value = event.target.value;
                        chooseDate(value === '' ? '' : formatDate(value));
                      }}
                    />
                  </span>
                </div>
                <p id={dateHintId} className="move-note" role={invalidDate ? 'alert' : undefined}>
                  {invalidDate
                    ? t.move.invalidDate(formatDate(firstDay.data))
                    : t.move.earliestDate(formatDate(firstDay.data))}
                </p>
                <button type="submit" className="button button-primary" disabled={busy}>
                  {t.move.snooze}
                </button>
              </form>
            ) : null}
          </div>
        </>
      ) : null}
      {failed ? (
        <div className="move-note">
          <p role="alert">{t.toast.notSaved}</p>
          {assignmentDraft !== undefined ? (
            <button
              type="button"
              className="button button-quiet"
              onClick={() => assign(assignmentDraft)}
            >
              {t.inbox.retry}
            </button>
          ) : null}
        </div>
      ) : null}
    </DialogShell>
  );
}
