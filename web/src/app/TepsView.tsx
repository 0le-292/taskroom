import { useQuery, useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext, useRef, useId, useState } from 'react';
import { DialogShell } from '@/components/DialogShell';
import { DisclosureSection } from '@/components/DisclosureSection';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { useToggleMotion } from '@/components/motion';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH } from '@/lib/tasks';
import { tepsQuery, saveTep, pauseTep, deleteTep, checkTep } from '@/lib/tepRecords';
import {
  isDueToday,
  tepGroupsOf,
  lastDueDays,
  tepWeeks,
  WEEKDAYS,
  type Tep,
  type TepDay,
  type Weekday,
} from '@/lib/teps';
import { BerlinDayContext } from './berlinDay';
import { queryClient } from './queryClient';
import { usePhoneLayout } from './useTaskActions';

const labels = t.teps;
type Change = { type: 'create' } | { type: 'edit' | 'delete'; tep: Tep };
function refresh() {
  return queryClient.invalidateQueries({ queryKey: tepsQuery.queryKey });
}

function TepDialog({ change, close }: { change: Change; close: () => void }) {
  const titleId = useId();
  const existing = change.type === 'create' ? undefined : change.tep;
  const [id] = useState(() => existing?.id ?? newTaskId());
  const [title, setTitle] = useState(existing?.title ?? '');
  const [days, setDays] = useState<Weekday[]>(existing?.days ?? [...WEEKDAYS]);
  const deleting = change.type === 'delete';
  const tooLong = Array.from(title.trim()).length > TITLE_MAX_LENGTH;
  const invalid = !deleting && (!title.trim() || tooLong || !days.length);
  const save = useMutation({
    mutationFn: async () => {
      if (deleting) await deleteTep(id);
      else await saveTep(id, { title: title.trim(), days }, existing);
    },
    onSuccess: async () => {
      await refresh();
      close();
    },
  });
  return (
    <DialogShell
      title={deleting ? labels.delete : existing ? labels.editTitle : labels.create}
      titleId={titleId}
      testid="tep-dialog"
      scrimClassName="form-scrim"
      fitVisualViewport
      onClose={() => {
        if (!save.isPending) close();
      }}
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
                onChange={(event) => setTitle(event.target.value)}
                aria-invalid={tooLong || undefined}
                autoComplete="off"
                autoFocus
                readOnly={save.isPending}
              />
              {tooLong ? <span className="field-error">{labels.tooLong}</span> : null}
            </label>
            <div className="tep-options">
              <button
                type="button"
                className="button button-secondary"
                disabled={save.isPending}
                aria-pressed={days.length === 7}
                onClick={() => setDays([...WEEKDAYS])}
              >
                {labels.every}
              </button>
              {WEEKDAYS.map((day) => (
                <button
                  type="button"
                  className="button button-secondary"
                  key={day}
                  disabled={save.isPending}
                  aria-pressed={days.length < 7 && days.includes(day)}
                  onClick={() =>
                    setDays(
                      days.length === 7
                        ? [day]
                        : WEEKDAYS.filter((d) =>
                            d === day ? !days.includes(d) : days.includes(d),
                          ),
                    )
                  }
                >
                  {labels.weekdays[day]}
                </button>
              ))}
            </div>
          </>
        )}
        {save.isError ? (
          <p className="field-error" role="alert">
            {t.toast.notSaved}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={close}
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
  const due = isDueToday(tep, today);
  const done = tep.done.includes(today);
  const button = useRef<HTMLButtonElement>(null);
  const animate = useToggleMotion(button, done, { on: 'ticked', off: 'unticked' });
  const change = useMutation({
    mutationFn: async (action: 'pause' | 'check') => {
      if (action === 'pause') await pauseTep(tep.id, !tep.paused);
      else await checkTep(tep.id, today, !done);
    },
    onMutate: async (action) => {
      if (action !== 'check') return;
      await queryClient.cancelQueries({ queryKey: tepsQuery.queryKey });
      const optimistic = {
        ...tep,
        done: done ? tep.done.filter((d) => d !== today) : [...tep.done, today],
      };
      queryClient.setQueryData(tepsQuery.queryKey, (rows) =>
        rows?.map((row) => (row.id === tep.id ? optimistic : row)),
      );
      return { tep };
    },
    onError: (_error, _action, context) => {
      if (context)
        queryClient.setQueryData(tepsQuery.queryKey, (rows) =>
          rows?.map((row) =>
            row.id === context.tep.id && row.updated === context.tep.updated ? context.tep : row,
          ),
        );
    },
    // A conflict means the displayed day or rhythm is stale.
    onSettled: refresh,
  });
  const recent = lastDueDays(tep, today);
  const weeks = expanded ? tepWeeks(tep, today) : [];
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
            disabled={change.isPending}
            onClick={() => {
              animate();
              change.mutate('check');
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
          onClick={() => setExpanded(!expanded)}
        >
          <span className="tep-info">
            <span>{tep.title}</span>
            <span className="tep-meta">
              {tep.days.length === 7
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
          triggerLabel={t.projects.actions(tep.title)}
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
                  change.mutate('pause');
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
      {weeks.length ? (
        <div className="tep-weeks tep-meta" role="img" aria-label={labels.weeks}>
          {weeks.map((row) => (
            <div key={row.weekday}>
              {labels.weekdays[row.weekday]}
              <Squares days={row.weeks} />
            </div>
          ))}
        </div>
      ) : null}
      {change.isError ? (
        <p className="field-error" role="alert">
          {t.toast.notSaved}
        </p>
      ) : null}
    </div>
  );
}

export function TepsView() {
  const query = useQuery(tepsQuery);
  const [change, setChange] = useState<Change>();
  const { due, notToday, paused } = tepGroupsOf(query.data ?? [], useContext(BerlinDayContext));
  const row = (tep: Tep) => <TepRow key={tep.id} tep={tep} edit={setChange} />;
  return (
    <main className="task-view">
      <div className="tool-view-body projects-content teps-content">
        <header className="projects-heading">
          <Link to="/" className="icon-button projects-back" aria-label={t.task.back}>
            <Icon name="chevronLeft" />
          </Link>
          <h1>{labels.title}</h1>
          <button className="button button-secondary" onClick={() => setChange({ type: 'create' })}>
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
        {query.data?.length === 0 ? (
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
        {change ? <TepDialog change={change} close={() => setChange(undefined)} /> : null}
      </div>
    </main>
  );
}
