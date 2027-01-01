import { useId, type ReactNode } from 'react';

import { t } from '@/i18n/en';

import { DialogShell } from './DialogShell';
import { Icon } from './Icon';

export function ActionSheet({
  title,
  testid,
  onClose,
  onSwipe,
  preventDismiss,
  preventSwipe,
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
      preventDismiss={preventDismiss}
      preventSwipe={preventSwipe}
      onSwipe={onSwipe}
      onClose={onClose}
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
