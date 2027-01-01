import { useRef } from 'react';

import { useLeaveMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import { MeldungsStapel } from '@/muster/MeldungsStapel';
import { useNeu } from '@/muster/schalter';

import { formatDate } from '@/lib/format';
import { dismissToast, useToast, type Toast } from './toast';

/** Meldung am unteren Rand: "Completed" bzw. "Moved to trash" mit Undo, oder ein Fehler. */
export function ToastBar({
  inContextSheet = false,
}: {
  inContextSheet?: boolean;
}): React.JSX.Element {
  const neu = useNeu('meldungen');
  const toast = useToast();
  if (neu) return <MeldungsStapel inContextSheet={inContextSheet} />;

  return (
    <div
      className={inContextSheet ? 'context-toast-region' : 'toast-region'}
      role="status"
      aria-live="polite"
    >
      {toast === null ? null : <ToastMessage key={toast.key} toast={toast} />}
    </div>
  );
}

export function toastText(toast: Toast): string {
  return toast.kind === 'completed' && toast.nextDate
    ? t.toast.completedNext(formatDate(toast.nextDate))
    : toast.kind === 'columnDeleted'
      ? t.toast.columnDeleted(toast.column ?? '')
      : t.toast[toast.kind];
}

function ToastMessage({ toast }: { toast: Toast }): React.JSX.Element {
  const message = useRef<HTMLDivElement>(null);
  useLeaveMotion(message);
  return (
    <div className="toast" ref={message}>
      <span className="toast-text">{toastText(toast)}</span>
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
