import { skipToken, useQuery } from '@tanstack/react-query';
import { useContext, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { PickDateInput } from '@/components/PickDateInput';
import { t } from '@/i18n/en';
import type { DueChoice } from '@/lib/dueDate';
import { berlinToday, berlinTomorrow, formatDate, parsePickedDate, serverTime } from '@/lib/format';
import type { Project, Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { queryClient } from './queryClient';
import { TaskChecklistProgress } from './TaskChecklist';
import { saveTaskDueDate } from './taskCommands';
import { TaskProgressUpdates, type ProgressUpdateActions } from './TaskProgressUpdates';
import { ToastBar } from './ToastBar';

export function TaskDetails({
  task,
  project,
  dueDateControl,
}: {
  task: Task;
  project: Project | undefined;
  dueDateControl?: ReactNode;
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
          {dueDateControl ?? <DueDateMenu task={task} />}
        </div>
      ) : null}
    </section>
  );
}

function DueDateLabel({ value, valueId }: { value: string; valueId: string }): React.JSX.Element {
  return (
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
  );
}

function DueDateMenu({ task }: { task: Task }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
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
      trigger={<DueDateLabel value={task.due_date} valueId={valueId} />}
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

export function TaskContextSheet({
  task,
  project,
  onClose,
  onShowChecklist,
}: {
  task: Task;
  project: Project | undefined;
  onClose: () => void;
  onShowChecklist: () => void;
}): React.JSX.Element {
  const [editing, setEditing] = useState(false);
  const [progressActions, setProgressActions] = useState<ProgressUpdateActions>();
  const firstProgressAction = useRef<HTMLButtonElement>(null);
  const returnToProgress = useRef<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const valueId = useId();
  const dueDateTrigger = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const openedDueDate = useRef(false);

  useEffect(() => {
    if (editing) {
      firstChoice.current?.focus();
    } else if (openedDueDate.current) {
      dueDateTrigger.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (progressActions) {
      firstProgressAction.current?.focus();
    } else {
      returnToProgress.current?.();
      returnToProgress.current = null;
    }
  }, [progressActions]);

  function closeProgressActions(): void {
    returnToProgress.current = () => progressActions?.trigger.focus();
    setProgressActions(undefined);
  }

  let page = { title: t.inspector.title as string, testid: 'context-sheet', onClose };
  if (editing) {
    page = {
      title: t.dueDate.field,
      testid: 'due-date-sheet',
      onClose: () => setEditing(false),
    };
  } else if (progressActions) {
    page = {
      title: t.progressUpdates.more,
      testid: 'progress-update-actions',
      onClose: closeProgressActions,
    };
  }

  return (
    <ActionSheet
      title={page.title}
      testid={page.testid}
      preventDismiss={busy}
      onClose={page.onClose}
    >
      <div hidden={editing || progressActions !== undefined}>
        <TaskDetails
          task={task}
          project={project}
          dueDateControl={
            <button
              ref={dueDateTrigger}
              type="button"
              className="menu-item"
              aria-haspopup="dialog"
              aria-label={t.dueDate.field}
              aria-describedby={valueId}
              onClick={() => {
                openedDueDate.current = true;
                setEditing(true);
              }}
            >
              <DueDateLabel value={task.due_date} valueId={valueId} />
            </button>
          }
        />
        <TaskProgressUpdates taskId={task.id} onOpenActions={setProgressActions} />
        <TaskChecklistProgress taskId={task.id} onShow={onShowChecklist} />
      </div>
      {progressActions ? (
        <>
          <button
            ref={firstProgressAction}
            type="button"
            className="menu-item"
            onClick={() => {
              setProgressActions(undefined);
              progressActions.edit();
            }}
          >
            <Icon name="pencil" />
            {t.progressUpdates.edit}
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              returnToProgress.current = progressActions.focusSection;
              setProgressActions(undefined);
              progressActions.remove();
            }}
          >
            <Icon name="trash" />
            {t.task.delete}
          </button>
        </>
      ) : null}
      {editing ? (
        <DueDateChoices
          task={task}
          busy={busy}
          firstChoiceRef={firstChoice}
          onBusyChange={setBusy}
          onSaved={() => setEditing(false)}
        />
      ) : null}
      <ToastBar inContextSheet />
    </ActionSheet>
  );
}

const draftKey = (taskId: string) => ['due-date-draft', taskId] as const;

function DueDateChoices({
  task,
  busy,
  firstChoiceRef,
  onBusyChange,
  onSaved,
}: {
  task: Task;
  busy: boolean;
  firstChoiceRef?: Ref<HTMLButtonElement>;
  onBusyChange: (busy: boolean) => void;
  onSaved: () => void;
}): React.JSX.Element {
  const key = draftKey(task.id);
  const { data: draft } = useQuery<string>({
    queryKey: key,
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const [date, setDate] = useState(draft ?? '');
  const [pickingDate, setPickingDate] = useState(date !== '');
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(date !== '');
  const failureFocus = useRef<HTMLElement | null>(null);
  const hintId = useId();
  const day = useContext(BerlinDayContext);
  const dueToday = task.due_date === day;
  const dueTomorrow = task.due_date === berlinTomorrow(new Date(day));
  const firstDay = useQuery({
    queryKey: ['due-date', 'first-day', day],
    queryFn: async ({ signal }) => berlinToday(await serverTime(signal)),
    enabled: pickingDate,
    gcTime: 0,
  });

  useEffect(() => {
    if (failed && document.activeElement === document.body) failureFocus.current?.focus();
  }, [failed]);

  async function save(choice: DueChoice, source: HTMLElement): Promise<void> {
    failureFocus.current = source;
    onBusyChange(true);
    setFailed(false);
    const saved = await saveTaskDueDate(task.id, choice);
    onBusyChange(false);
    if (saved) {
      queryClient.removeQueries({ queryKey: key, exact: true });
      onSaved();
    } else {
      if (pickingDate && date !== '') queryClient.setQueryData(key, date);
      setFailed(true);
      if (pickingDate) void firstDay.refetch();
    }
  }

  return (
    <>
      <button
        ref={firstChoiceRef}
        type="button"
        className="menu-item due-date-option"
        aria-current={dueToday || undefined}
        disabled={busy}
        onClick={(event) => void save('today', event.currentTarget)}
      >
        {t.task.today}
        {dueToday ? <Icon name="check" /> : null}
      </button>
      <button
        type="button"
        className="menu-item due-date-option"
        aria-current={dueTomorrow || undefined}
        disabled={busy}
        onClick={(event) => void save('tomorrow', event.currentTarget)}
      >
        {t.move.tomorrow}
        {dueTomorrow ? <Icon name="check" /> : null}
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
        <button
          type="button"
          className="menu-item"
          disabled={busy}
          onClick={(event) => void save('', event.currentTarget)}
        >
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
            const focused = document.activeElement;
            const source =
              focused instanceof HTMLElement && event.currentTarget.contains(focused)
                ? focused
                : event.currentTarget.querySelector('input');
            if (source) void save(picked, source);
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
              if (queryClient.getQueryData(key) !== undefined) queryClient.setQueryData(key, value);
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
