import { useId, type ReactNode } from 'react';

import { t } from '@/i18n/en';

import { DialogShell } from './DialogShell';
import { Icon } from './Icon';

export function ActionSheet({
  title,
  testid,
  onClose,
  onSwipe,
  preventDismiss = false,
  preventSwipe = false,
  fitVisualViewport,
  children,
}: {
  title: string;
  testid?: string;
  onClose: () => void;
  onSwipe?: () => void;
  preventDismiss?: boolean;
  preventSwipe?: boolean;
  fitVisualViewport?: boolean | undefined;
  children: ReactNode;
}): React.JSX.Element {
  const titleId = useId();

  return (
    <DialogShell
      title={title}
      titleId={titleId}
      testid={testid}
      scrimClassName="move-sheet-scrim"
      fitVisualViewport={fitVisualViewport}
      preventSwipe={preventDismiss || preventSwipe}
      onSwipe={onSwipe}
      onClose={() => {
        if (!preventDismiss) onClose();
      }}
    >
      <button
        type="button"
        className="icon-button move-close"
        aria-label={t.move.close}
        disabled={preventDismiss}
        onClick={onClose}
      >
        <Icon name="x" />
      </button>
      {children}
    </DialogShell>
  );
}
