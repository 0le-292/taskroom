import { useMutation } from '@tanstack/react-query';
import { useContext, useId } from 'react';

import { DialogShell } from '@/components/DialogShell';
import { t } from '@/i18n/en';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH, worksetQuery } from '@/lib/tasks';
import type { PeriodDays, Timeline } from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { useCreationDraft, type CreationDraft } from './creationDraft';
import { addPlannedTask } from './periodCommands';
import { periodWithLength } from './periodText';
import { queryClient } from './queryClient';

type PlanDraft = CreationDraft & {
  /** The last attempt, and whether it ever differed from one before. A lost answer may have saved that one. */
  sent?: { title: string; days: PeriodDays; corrected: boolean };
};

/**
 * The title of a new task for the chosen days. The title waits if the window closes, the days are chosen anew. If the task
 * is there after all, the next one is a new task (Spec M10, like Add task).
 */
export function PlanDialog({
  timeline,
  days,
  onClose,
}: {
  timeline: Timeline;
  days: PeriodDays;
  onClose: () => void;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  const titleId = useId();
  const errorId = useId();
  const { draft, update, drop } = useCreationDraft<PlanDraft>(
    ['newPlannedTask', timeline.project, timeline.id],
    () => ({ id: newTaskId(), name: '' }),
    ({ id, failed, sent }) =>
      failed && queryClient.getQueryData(worksetQuery.queryKey)?.some((task) => task.id === id)
        ? sent?.title
        : undefined,
  );
  const title = draft.name.trim();
  const tooLong = Array.from(title).length > TITLE_MAX_LENGTH;
  const save = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      const { id, sent } = draft;
      const corrected =
        sent !== undefined &&
        (sent.corrected ||
          sent.title !== title ||
          sent.days.starts_on !== days.starts_on ||
          sent.days.ends_on !== days.ends_on);
      update({ sent: { title, days, corrected } });
      return addPlannedTask(timeline, { id, title, corrected }, days);
    },
    onError: () => update({ failed: true }),
    onSuccess: () => {
      drop();
      onClose();
    },
  });
  const error = tooLong
    ? t.inputTooLong(TITLE_MAX_LENGTH)
    : draft.failed && !save.isPending
      ? t.toast.notSaved
      : undefined;

  return (
    <DialogShell
      title={t.timeline.newTask}
      titleId={titleId}
      testid="plan-dialog"
      scrimClassName="form-scrim"
      preventDismiss={save.isPending}
      fitVisualViewport
      onClose={onClose}
    >
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (title && !tooLong && !save.isPending) save.mutate();
        }}
      >
        <p className="plan-days">
          {periodWithLength(days, today)}
          <span>{days.starts_on > today ? t.timeline.staysOut : t.timeline.straightToInbox}</span>
        </p>
        <input
          className="input"
          aria-label={t.capture.field}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder={t.capture.placeholder}
          autoComplete="off"
          autoFocus
          readOnly={save.isPending}
          value={draft.name}
          onChange={(event) => update({ name: event.target.value })}
        />
        {error ? (
          <p id={errorId} className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={() => {
              drop();
              onClose();
            }}
          >
            {t.capture.cancel}
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={save.isPending || !title || tooLong}
          >
            {t.timeline.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
