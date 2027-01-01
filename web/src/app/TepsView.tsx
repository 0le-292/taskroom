import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext, useRef, useId, useState } from 'react';
import { DialogShell } from '@/components/DialogShell';
import { DisclosureContent, DisclosureSection } from '@/components/DisclosureSection';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { useToggleMotion } from '@/components/motion';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';
import { isConflict } from '@/lib/errors';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH } from '@/lib/tasks';
import { saveTep, deleteTep, type TepFields } from '@/lib/tepRecords';
import {
  isDueToday,
  isEveryDay,
  tepGroupsOf,
  lastDueDays,
  tepWeeks,
  WEEKDAYS,
  type Tep,
  type TepDay,
  type Weekday,
} from '@/lib/teps';
import { BerlinDayContext } from './berlinDay';
import { useCreationDraft, type CreationDraft } from './creationDraft';
import { refreshTeps, useTepAction, useTeps } from './useTeps';
import { usePhoneLayout } from '@/components/phoneLayout';

const labels = t.teps;
type Change = { type: 'create' } | { type: 'edit' | 'delete'; tep: Tep };
type TepDraft = CreationDraft & {
  days: Weekday[];
  /** The first attempt. If it arrived after all, a retry only sends what was changed since. */
  firstSent?: TepFields;
};

export function TepDialog({ change, close }: { change: Change; close: () => void }) {
  const titleId = useId();
  const errorId = useId();
  const existing = change.type === 'create' ? undefined : change.tep;
  const { draft, update, drop } = useCreationDraft<TepDraft>(
    existing ? undefined : ['tep'],
    () => ({
      id: existing?.id ?? newTaskId(),
      name: existing?.title ?? '',
      days: existing?.days ?? [...WEEKDAYS],
    }),
  );
  const { id, name: title, days } = draft;
  const deleting = change.type === 'delete';
  const tooLong = Array.from(title.trim()).length > TITLE_MAX_LENGTH;
  const invalid = !deleting && (!title.trim() || tooLong || !days.length);
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      if (deleting) await deleteTep(id);
      else {
        const fields = { title: title.trim(), days };
        const firstSent = draft.firstSent ?? fields;
        update({ firstSent });
        await saveTep(id, fields, existing, firstSent);
      }
    },
    onError: () => update({ failed: true }),
    onSuccess: async () => {
      drop();
      await refreshTeps();
      close();
    },
  });
  return (
    <DialogShell
      title={deleting ? labels.delete : existing ? labels.editTitle : labels.create}
      titleId={titleId}
      testid="tep-dialog"
      scrimClassName="form-scrim"
      preventDismiss={save.isPending}
      fitVisualViewport
      onClose={close}
    >
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {deleting ? (
          <p>{labels.confirm(title)}</p>
        ) : (
          <>
            <label className="field">
              <input
                className="input"
                placeholder={labels.field}
                aria-label={labels.field}
                value={title}
                onChange={(event) => update({ name: event.target.value })}
                aria-invalid={tooLong || undefined}
                aria-describedby={tooLong ? errorId : undefined}
                autoComplete="off"
                autoFocus
                readOnly={save.isPending}
              />
              {tooLong ? (
                <span className="field-error" id={errorId}>
                  {t.inputTooLong(TITLE_MAX_LENGTH)}
                </span>
              ) : null}
            </label>
            <div className="tep-options" role="group" aria-label={labels.rhythm}>
              <button
                type="button"
                className="button button-secondary"
                disabled={save.isPending}
                aria-pressed={isEveryDay(days)}
                onClick={() => update({ days: [...WEEKDAYS] })}
              >
                {labels.every}
              </button>
              {WEEKDAYS.map((day) => (
                <button
                  type="button"
                  className="button button-secondary"
                  key={day}
                  disabled={save.isPending}
                  aria-pressed={!isEveryDay(days) && days.includes(day)}
                  onClick={() =>
                    update({
                      days: isEveryDay(days)
                        ? [day]
                        : WEEKDAYS.filter((d) =>
                            d === day ? !days.includes(d) : days.includes(d),
                          ),
                    })
                  }
                >
                  {labels.weekdays[day]}
                </button>
              ))}
            </div>
          </>
        )}
        {draft.failed && !save.isPending ? (
          <p className="field-error" role="alert">
            {t.toast.notSaved}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={() => {
              drop();
              close();
            }}
          >
            {t.projects.cancel}
          </button>
          <button
            type="submit"
            className={`button ${deleting ? 'project-danger' : 'button-primary'}`}
            disabled={save.isPending || invalid}
          >
            {deleting ? labels.delete : t.projects.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

function Squares({ days }: { days: (TepDay | null)[] }) {
  return (
    <span className="tep-squares">
      {days.map((day, index) => (
        <span key={index} data-done={day?.done} data-today={day?.today} />
      ))}
    </span>
  );
}

function TepRow({ tep, edit }: { tep: Tep; edit: (change: Change) => void }) {
  const today = useContext(BerlinDayContext);
  const phone = usePhoneLayout();
  const [expanded, setExpanded] = useState(false);
  const historyId = useId();
  const due = isDueToday(tep, today);
  const done = tep.done.includes(today);
  const actions = t.projects.actions(tep.title);
  const button = useRef<HTMLButtonElement>(null);
  const animate = useToggleMotion(button, done, { on: 'ticked', off: 'unticked' });
  const rowMutation = useTepAction();
  const failed = rowMutation.variables;
  // Yesterday's check can no longer be repeated.
  const showsError = rowMutation.isError && failed && (!('day' in failed) || failed.day === today);
  const recent = lastDueDays(tep, today);
  const weeks = expanded ? tepWeeks(tep, today) : [];
  const dueDays = weeks.flatMap((row) => row.weeks).filter((day) => day !== null);
  return (
    <div className="tep-row">
      <div className="tep-line">
        {due ? (
          <button
            className="task-check"
            ref={button}
            role="checkbox"
            aria-label={tep.title}
            aria-checked={done}
            disabled={rowMutation.isPending}
            onClick={() => {
              animate();
              rowMutation.mutate({ id: tep.id, day: today, done: !done });
            }}
          >
            <TaskCheck done={done} />
          </button>
        ) : (
          <span className="task-check" />
        )}
        <button
          className="tep-toggle"
          aria-expanded={expanded}
          aria-controls={expanded ? historyId : undefined}
          onClick={() => setExpanded((open) => !open)}
        >
          <span className="tep-info">
            <span>{tep.title}</span>
            <span className="tep-meta">
              {isEveryDay(tep.days)
                ? labels.every
                : tep.days.map((d) => labels.weekdays[d]).join(', ')}
              {!due && !tep.paused ? labels.notToday : null}
            </span>
          </span>
          {recent.length ? (
            <span
              role="img"
              aria-label={labels.summary(recent.filter((d) => d.done).length, recent.length)}
            >
              <Squares days={recent} />
            </span>
          ) : null}
        </button>
        <Menu
          align="end"
          floating
          sheet={phone}
          triggerClassName="icon-button"
          triggerLabel={actions}
          panelLabel={phone ? t.task.more : actions}
          trigger={<Icon name="more" />}
        >
          {(close) => (
            <>
              <MenuItem
                label={labels.edit}
                icon={<Icon name="pencil" />}
                onSelect={() => {
                  close();
                  edit({ type: 'edit', tep });
                }}
              />
              <MenuItem
                label={tep.paused ? labels.resume : labels.pause}
                onSelect={() => {
                  close();
                  rowMutation.mutate({ id: tep.id, paused: !tep.paused });
                }}
              />
              <MenuItem
                label={labels.delete}
                icon={<Icon name="trash" />}
                danger
                onSelect={() => {
                  close();
                  edit({ type: 'delete', tep });
                }}
              />
            </>
          )}
        </Menu>
      </div>
      <div>
        {expanded ? (
          <DisclosureContent id={historyId}>
            {weeks.length ? (
              <div
                className="tep-weeks tep-meta"
                role="img"
                aria-label={labels.weekSummary(
                  dueDays.filter((day) => day.done).length,
                  dueDays.length,
                )}
              >
                {weeks.map((row) => (
                  <div key={row.weekday}>
                    {labels.weekdays[row.weekday]}
                    <Squares days={row.weeks} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="tep-weeks tep-meta">{labels.noHistory}</p>
            )}
          </DisclosureContent>
        ) : null}
      </div>
      {showsError ? (
        <p className="field-error" role="alert">
          {isConflict(rowMutation.error) ? labels.outdated : t.toast.notSaved}
        </p>
      ) : null}
    </div>
  );
}

export function TepsView() {
  const { query, teps } = useTeps();
  const [dialog, setDialog] = useState<Change>();
  const { due, notToday, paused } = tepGroupsOf(teps, useContext(BerlinDayContext));
  const row = (tep: Tep) => <TepRow key={tep.id} tep={tep} edit={setDialog} />;
  return (
    <main className="task-view">
      <div className="tool-view-body projects-content teps-content">
        <header className="projects-heading">
          <Link to="/" className="icon-button projects-back" aria-label={t.task.back}>
            <Icon name="chevronLeft" />
          </Link>
          <h1>{labels.title}</h1>
          <button className="button button-secondary" onClick={() => setDialog({ type: 'create' })}>
            {labels.create}
          </button>
        </header>
        {query.isPending ? <p className="task-view-quiet">{t.inbox.loading}</p> : null}
        {query.isError ? (
          <LoadError
            className="task-view-quiet"
            message={labels.loadFailed}
            retry={() => void query.refetch()}
          />
        ) : null}
        {query.isSuccess && teps.length === 0 ? (
          <>
            <p>{labels.empty}</p>
            <p className="task-view-quiet">{labels.hint}</p>
          </>
        ) : null}
        {due.length + notToday.length > 0 ? (
          <div className="tep-list">{[...due, ...notToday].map(row)}</div>
        ) : null}
        {paused.length ? (
          <DisclosureSection
            variant="sidebar"
            className="sidebar-groups"
            title={labels.paused}
            count={paused.length}
          >
            <div className="tep-list">{paused.map(row)}</div>
          </DisclosureSection>
        ) : null}
        {dialog ? <TepDialog change={dialog} close={() => setDialog(undefined)} /> : null}
      </div>
    </main>
  );
}
