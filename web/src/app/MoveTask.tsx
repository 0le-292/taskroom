import { useQuery } from '@tanstack/react-query';
import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';

import { DialogShell, useFokusRueckgabe } from '@/components/DialogShell';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu } from '@/components/Menu';
import { PickDateInput } from '@/components/PickDateInput';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { t } from '@/i18n/en';
import { berlinTomorrow, formatDate, parsePickedDate, serverTime } from '@/lib/format';
import type { ProjectToolKind } from '@/lib/projectTools';
import {
  assignPatch,
  type AssignTarget,
  type PickedDate,
  type SnoozeChoice,
} from '@/lib/taskActions';
import { AREAS, projectsQuery, type Task } from '@/lib/tasks';
import { periodOf, snoozeUntilStart } from '@/lib/timeline';
import { timelineDataQuery } from '@/lib/timelineRecords';

import { BerlinDayContext } from './berlinDay';
import { removedOnMove, type MoveLoss } from './blockerCommands';
import { assignTask, moveTask } from './taskCommands';
import { useInboxExit } from './useTaskActions';

// Compare the names shown to the user as well as the tool identities.
function warningKey({ blockedByCount, tools }: MoveLoss): string {
  return JSON.stringify([
    blockedByCount,
    tools.map(({ kind, tool: { id, name } }) => [kind, id, name]),
  ]);
}

function leavesText(kind: ProjectToolKind, name: string): string {
  switch (kind) {
    case 'board':
      return t.move.leaves([name]);
    case 'matrix':
      return t.move.leavesMatrix(name);
    case 'timeline':
      return t.move.leavesTimeline(name);
  }
}

export function MoveButton({
  task,
  placement,
  disabled = false,
}: {
  task: Task;
  disabled?: boolean;
  placement: 'inspector' | 'action-bar';
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const label = (
    <>
      <span>{t.move.title}</span>
      {placement === 'inspector' ? <Icon name="chevronDown" /> : null}
    </>
  );
  const buttonClass = 'button button-secondary move-trigger';

  // Keep the space beside Complete until its check disappears. A done Task cannot move.
  if (disabled) {
    return (
      <button type="button" className={buttonClass} aria-disabled="true" tabIndex={-1}>
        {label}
      </button>
    );
  }

  if (placement === 'inspector') {
    return (
      <Menu
        className="move-menu"
        align="end"
        panelRole="region"
        preventDismiss={busy}
        trigger={label}
        triggerClassName={buttonClass}
        triggerLabel={t.move.title}
      >
        {(close) => <MoveChoices task={task} busy={busy} onBusyChange={setBusy} onClose={close} />}
      </Menu>
    );
  }

  function close(): void {
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className={buttonClass}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open ? (
        <DialogShell
          title={t.move.title}
          titleId={titleId}
          testid="move-sheet"
          preventDismiss={busy}
          scrimClassName="move-sheet-scrim"
          onClose={close}
        >
          <button
            type="button"
            className="icon-button move-close"
            onClick={close}
            disabled={busy}
            aria-label={t.move.close}
          >
            <Icon name="x" />
          </button>
          <MovePopover task={task} busy={busy} onBusyChange={setBusy} onClose={close} />
        </DialogShell>
      ) : null}
    </>
  );
}

function MovePopover(props: ComponentProps<typeof MoveChoices>): React.JSX.Element {
  useFokusRueckgabe();
  return <MoveChoices {...props} />;
}

function MoveChoices({
  task,
  busy,
  onBusyChange,
  onClose,
}: {
  task: Task;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
}): React.JSX.Element {
  const dateHintId = useId();
  const dateForm = useRef<HTMLFormElement>(null);
  const retryAssignment = useRef<HTMLButtonElement>(null);
  const confirmMove = useRef<HTMLButtonElement>(null);
  const chosenRow = useRef<HTMLButtonElement>(null);
  const projects = useQuery(projectsQuery);
  const prepareInboxExit = useInboxExit(true);
  const [failed, setFailed] = useState(false);
  const [confirmation, setConfirmation] = useState<{ target: AssignTarget } & MoveLoss>();
  const [assignmentDraft, setAssignmentDraft] = useState<AssignTarget>();
  const [pickingDate, setPickingDate] = useState(false);
  const [date, setDate] = useState('');
  const [invalidDate, setInvalidDate] = useState(false);
  const firstDay = useQuery({
    queryKey: ['snooze', 'first-day'],
    queryFn: async ({ signal }) => berlinTomorrow(await serverTime(signal)),
    enabled: pickingDate,
    gcTime: 0,
  });
  const hasDateForm = pickingDate && firstDay.data !== undefined;
  const pickedDate = parsePickedDate(date);
  const timelines = useQuery({ ...timelineDataQuery, staleTime: Infinity });
  const untilStart = snoozeUntilStart(
    periodOf(timelines.isSuccess ? timelines.data : undefined, task),
    useContext(BerlinDayContext),
  );

  useEffect(() => {
    if (hasDateForm) dateForm.current?.scrollIntoView({ block: 'nearest' });
  }, [hasDateForm]);

  useEffect(() => {
    if (failed) (confirmMove.current ?? retryAssignment.current)?.focus();
  }, [failed]);

  useEffect(() => {
    if (!confirmation) chosenRow.current?.focus();
  }, [confirmation]);

  function chooseDate(value: string): void {
    setDate(value);
    setInvalidDate(false);
  }

  async function save(change: () => Promise<boolean>, afterSave?: () => void): Promise<void> {
    onBusyChange(true);
    setFailed(false);
    const saved = await change();
    onBusyChange(false);
    if (saved) {
      onClose();
      afterSave?.();
    } else {
      setFailed(true);
      if (pickingDate) {
        void firstDay.refetch();
      }
    }
  }

  async function assign(target: AssignTarget, confirmed?: MoveLoss): Promise<void> {
    setAssignmentDraft(target);
    onBusyChange(true);
    setFailed(false);
    const loss = await removedOnMove(task.id, assignPatch(target).project ?? '').catch(
      () => undefined,
    );
    if (
      !loss ||
      ((loss.blockedByCount > 0 || loss.tools.length > 0) &&
        (!confirmed || warningKey(loss) !== warningKey(confirmed)))
    ) {
      if (!loss) setFailed(true);
      else setConfirmation({ target, ...loss });
      onBusyChange(false);
      return;
    }
    await save(() => assignTask(task.id, target));
  }

  function move(choice: 'waiting' | SnoozeChoice): void {
    setAssignmentDraft(undefined);
    const exitInbox = prepareInboxExit(task);
    void save(() => moveTask(task.id, choice), exitInbox);
  }

  function assignmentRow(
    label: string,
    target: AssignTarget,
    current: boolean,
    symbol?: ReactNode,
  ): React.JSX.Element {
    return (
      <button
        type="button"
        className="menu-item move-assignment"
        aria-current={current || undefined}
        disabled={busy}
        onClick={(event) => {
          chosenRow.current = event.currentTarget;
          if (current) onClose();
          else void assign(target);
        }}
      >
        {symbol}
        <span>{label}</span>
        {current ? <Icon name="check" /> : null}
      </button>
    );
  }

  return (
    <>
      {confirmation ? (
        // A changed warning asks again, with the focus back on Cancel.
        <div className="move-confirm" key={warningKey(confirmation)}>
          {confirmation.blockedByCount > 0 ? (
            <p>{t.move.removes(confirmation.blockedByCount)}</p>
          ) : null}
          {confirmation.tools.every((t) => t.kind === 'board') ? (
            confirmation.tools.length ? (
              <p>{t.move.leaves(confirmation.tools.map(({ tool }) => tool.name))}</p>
            ) : null
          ) : (
            confirmation.tools.map(({ kind, tool }) => (
              <p key={kind + tool.id}>{leavesText(kind, tool.name)}</p>
            ))
          )}
          {failed ? (
            <p className="move-note" role="alert">
              {t.toast.notSaved}
            </p>
          ) : null}
          <div>
            <button
              type="button"
              autoFocus
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                setFailed(false);
                setConfirmation(undefined);
              }}
            >
              {t.move.cancel}
            </button>
            <button
              ref={confirmMove}
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => void assign(confirmation.target, confirmation)}
            >
              {t.move.title}
            </button>
          </div>
        </div>
      ) : null}
      <div className="move-choices-panel" hidden={confirmation !== undefined}>
        <div role="group" aria-label={t.move.assignment}>
          {assignmentRow(t.move.unassigned, 'none', task.area === '' && task.project === '')}
          {AREAS.map((area) => (
            <div
              className="move-area"
              data-area={area}
              key={area}
              role="group"
              aria-label={t.areaFilter.options[area]}
            >
              <p className="move-area-title">{t.areaFilter.options[area]}</p>
              {assignmentRow(
                t.move.areaOnly(t.areaFilter.options[area]),
                { area },
                task.area === area && task.project === '',
              )}
              {projects.data
                ?.filter((project) => project.area === area)
                .map((project) => (
                  <div key={project.id} data-project-color={project.color}>
                    {assignmentRow(
                      project.name,
                      { project },
                      project.id === task.project,
                      <ProjectSymbol symbol={project.symbol} />,
                    )}
                  </div>
                ))}
            </div>
          ))}
          {projects.isPending ? <p className="move-note">{t.inbox.loading}</p> : null}
          {projects.isError ? (
            <div className="move-note" role="alert">
              <p>{t.inbox.projectsLoadFailed}</p>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => void projects.refetch()}
              >
                {t.inbox.retry}
              </button>
            </div>
          ) : null}
          {failed && assignmentDraft !== undefined ? (
            <div className="move-note">
              <p role="alert">{t.toast.notSaved}</p>
              <button
                ref={retryAssignment}
                type="button"
                className="button button-secondary"
                onClick={() => void assign(assignmentDraft)}
              >
                {t.inbox.retry}
              </button>
            </div>
          ) : null}
        </div>
        {task.availability === 'available' ? (
          <>
            <div className="move-section">
              <button
                type="button"
                className="menu-item"
                onClick={() => move('waiting')}
                disabled={busy}
              >
                <Icon name="hourglass" />
                {t.move.waiting}
              </button>
            </div>
            <div className="move-snooze move-section" role="group" aria-label={t.move.snooze}>
              <p className="move-area-title">
                <Icon name="clock" />
                {t.move.snooze}
              </p>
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
                {untilStart ? (
                  <button
                    type="button"
                    className="button button-quiet"
                    disabled={busy}
                    onClick={() => move(untilStart as PickedDate)}
                  >
                    {t.move.untilStart(formatDate(untilStart))}
                  </button>
                ) : null}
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
                <LoadError
                  className="move-note"
                  message={t.move.dateLoadFailed}
                  retry={() => void firstDay.refetch()}
                />
              ) : null}
              {pickingDate && firstDay.data !== undefined ? (
                <form
                  ref={dateForm}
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
                  <PickDateInput
                    value={date}
                    min={firstDay.data}
                    describedBy={dateHintId}
                    invalid={invalidDate}
                    disabled={busy}
                    onChange={chooseDate}
                  />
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
        {failed && assignmentDraft === undefined ? (
          <p className="move-note" role="alert">
            {t.toast.notSaved}
          </p>
        ) : null}
      </div>
    </>
  );
}
