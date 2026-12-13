import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { formatDate, purgeDate } from '@/lib/format';
import { worksetQuery } from '@/lib/tasks';
import { trashOf } from '@/lib/workset';

import { runAction } from './taskCommands';

/**
 * Trash (Spec M1, User Stories 22–24): jede geloeschte Task mit Loesch- und Purge-Datum und dem
 * Knopf Restore. Endgueltig loeschen von Hand gibt es in M1 nicht.
 */
export function TrashView(): React.JSX.Element {
  const workset = useQuery(worksetQuery);
  const trash = workset.data ? trashOf(workset.data) : [];

  return (
    <main className="task-view trash-view">
      <header className="task-topbar">
        <Link to="/" className="icon-button" aria-label={t.task.back}>
          <Icon name="chevronLeft" />
        </Link>
      </header>
      <div className="trash-body">
        <h1 className="trash-title">{t.trash.title}</h1>
        {workset.isPending ? null : trash.length === 0 ? (
          <p className="task-view-quiet">{t.trash.empty}</p>
        ) : (
          <ul className="trash-list">
            {trash.map((task) => (
              <li key={task.id} className="trash-item">
                <div className="trash-item-text">
                  <span className="trash-item-title">{task.title}</span>
                  <span className="trash-item-meta">
                    {t.trash.deletedOn(formatDate(task.deleted_at), purgeDate(task.deleted_at))}
                  </span>
                </div>
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => void runAction(task.id, 'restore')}
                >
                  <Icon name="restore" />
                  <span>{t.trash.restore}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
