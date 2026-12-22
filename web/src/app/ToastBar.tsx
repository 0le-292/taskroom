import { t } from '@/i18n/en';

import { dismissToast, useToast } from './toast';

/** Meldung am unteren Rand: "Completed" bzw. "Moved to trash" mit Undo, oder ein Fehler. */
export function ToastBar({
  inContextSheet = false,
}: {
  inContextSheet?: boolean;
}): React.JSX.Element {
  const toast = useToast();

  return (
    <div
      className={inContextSheet ? 'context-toast-region' : 'toast-region'}
      role="status"
      aria-live="polite"
    >
      {toast === null ? null : (
        <div className="toast" key={toast.key}>
          <span className="toast-text">{t.toast[toast.kind]}</span>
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
      )}
    </div>
  );
}
