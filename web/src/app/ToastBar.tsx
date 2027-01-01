import { useContext, useRef } from 'react';

import { useStackMotion } from '@/components/motion';
import { t } from '@/i18n/en';

import { formatDayRange, formatShortDate } from '@/lib/format';
import { BerlinDayContext } from './berlinDay';
import { weekdayName } from './periodText';
import { dismissToast, useToasts, type Toast } from './toast';

/** Meldung am unteren Rand: "Completed" bzw. "Moved to trash" mit Undo, oder ein Fehler. */
export function ToastBar({
  inContextSheet = false,
}: {
  inContextSheet?: boolean;
}): React.JSX.Element {
  const toasts = useToasts();

  return (
    <div
      className={inContextSheet ? 'context-toast-region' : 'toast-region'}
      role="status"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <ToastMessage key={toast.key} toast={toast} stack={toasts} />
      ))}
    </div>
  );
}

function messageOf({ kind, nextDate, column = '', days }: Toast, today: string): string {
  const { starts_on, ends_on } = days ?? { starts_on: today, ends_on: today };
  switch (kind) {
    case 'completed':
      return nextDate ? t.toast.completedNext(formatShortDate(nextDate, today)) : t.toast.completed;
    case 'columnDeleted':
      return t.toast.columnDeleted(column);
    case 'plannedSnoozed':
    case 'planReturns':
      return t.toast[kind](formatDayRange(starts_on, starts_on, today, weekdayName));
    case 'planMoved':
      return t.toast.planMoved(formatDayRange(starts_on, ends_on, today));
    default:
      return t.toast[kind];
  }
}

function ToastMessage({
  toast,
  stack,
}: {
  toast: Toast;
  stack: readonly Toast[];
}): React.JSX.Element {
  const message = useRef<HTMLDivElement>(null);
  const day = useContext(BerlinDayContext);
  useStackMotion(message, stack);
  const stackTitle =
    Boolean(toast.nextDate) ||
    toast.kind === 'progressUpdateDeleted' ||
    toast.kind === 'checklistItemDeleted' ||
    toast.kind === 'notSaved';
  return (
    <div className="toast" ref={message}>
      <span className="toast-text" data-stack={stackTitle && toast.title ? '' : undefined}>
        <span>{messageOf(toast, day)}</span>
        {toast.title && <span className="toast-title">{toast.title}</span>}
      </span>
      {toast.undo === undefined ? (
        <button type="button" className="toast-action" onClick={() => dismissToast(toast.key)}>
          {t.toast.dismiss}
        </button>
      ) : (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            dismissToast(toast.key);
            toast.undo?.();
          }}
        >
          {t.toast.undo}
        </button>
      )}
    </div>
  );
}
