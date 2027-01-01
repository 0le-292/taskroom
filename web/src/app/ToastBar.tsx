import { useContext, useRef } from 'react';

import { useStackMotion } from '@/components/motion';
import { t } from '@/i18n/en';

import { formatShortDate } from '@/lib/format';
import { BerlinDayContext } from './berlinDay';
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
        <span>
          {toast.kind === 'completed' && toast.nextDate
            ? t.toast.completedNext(formatShortDate(toast.nextDate, day))
            : toast.kind === 'columnDeleted'
              ? t.toast.columnDeleted(toast.column ?? '')
              : t.toast[toast.kind]}
        </span>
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
