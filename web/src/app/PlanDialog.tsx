import { useMutation } from '@tanstack/react-query';
import { useContext, useId, useRef, useState } from 'react';

import { DialogShell } from '@/components/DialogShell';
import { t } from '@/i18n/en';
import { newTaskId } from '@/lib/taskActions';
import { TITLE_MAX_LENGTH } from '@/lib/tasks';
import type { PeriodDays, Timeline } from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { addPlannedTask } from './periodCommands';
import { periodWithLength } from './periodText';

/** The title of a new task for the chosen days. */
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
  const [text, setText] = useState('');
  /**
   * A lost answer may have saved the task. The same ID keeps the retry from creating a second one, and a title
   * changed since then stays `corrected` until it is saved.
   */
  const attempt = useRef<{ id: string; title: string; corrected: boolean }>(undefined);
  const title = text.trim();
  const tooLong = Array.from(title).length > TITLE_MAX_LENGTH;
  const save = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      const last = attempt.current ?? { id: newTaskId(), title, corrected: false };
      attempt.current = {
        id: last.id,
        title,
        corrected: last.corrected || last.title !== title,
      };
      return addPlannedTask(timeline, attempt.current, days);
    },
    onSuccess: onClose,
  });
  const error = tooLong
    ? t.inputTooLong(TITLE_MAX_LENGTH)
    : save.isError
      ? t.capture.notSaved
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
          value={text}
          onChange={(event) => setText(event.target.value)}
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
            onClick={onClose}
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
