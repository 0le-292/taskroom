import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';

/** Ansicht aus dem App menu (All done, Trash, Settings): Zurück am iPhone, Überschrift, Inhalt. */
export function ToolView({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <main className="task-view">
      <div className="tool-view-body">
        <header className="tool-view-heading">
          <Link to="/" className="icon-button" aria-label={t.task.back}>
            <Icon name="chevronLeft" />
          </Link>
          <h1 className="tool-view-title">{title}</h1>
        </header>
        {children}
      </div>
    </main>
  );
}
