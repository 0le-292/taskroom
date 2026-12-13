import { useId, type ReactNode } from 'react';

import { t } from '@/i18n/en';

import { DialogShell } from './DialogShell';
import { Icon } from './Icon';

export function ActionSheet({
  title,
  testid,
  onClose,
  children,
}: {
  title: string;
  testid: string;
  onClose: () => void;
  children: ReactNode;
}): React.JSX.Element {
  const titleId = useId();

  return (
    <DialogShell
      title={title}
      titleId={titleId}
      testid={testid}
      scrimClassName="move-sheet-scrim"
      onClose={onClose}
    >
      <button
        type="button"
        className="icon-button move-close"
        aria-label={t.move.close}
        onClick={onClose}
      >
        <Icon name="x" />
      </button>
      {children}
    </DialogShell>
  );
}
