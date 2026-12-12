import { useQuery } from '@tanstack/react-query';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { inboxQuery } from '@/lib/tasks';

import { AppMenu } from './AppMenu';

/**
 * Sidebar (GLOSSARY.md): Kennung mit App menu und die Inbox, neueste Task oben. Am iPhone ist sie
 * der Startbildschirm. Erfassen, Auswaehlen und Done list kommen mit M1.2; bis dahin sind die
 * Zeilen reine Anzeige (keine toten Knoepfe).
 */
export function Sidebar(): React.JSX.Element {
  const inbox = useQuery(inboxQuery);

  return (
    <nav className="sidebar" aria-label={t.inbox.title}>
      <header className="sidebar-header">
        <AppMenu />
      </header>

      <section className="sidebar-section" aria-labelledby="inbox-heading">
        <h2 id="inbox-heading" className="section-heading">
          <Icon name="inbox" />
          <span className="section-heading-label">{t.inbox.title}</span>
          {inbox.data && inbox.data.length > 0 ? (
            <span className="count">{inbox.data.length}</span>
          ) : null}
        </h2>

        {inbox.isPending ? (
          <p className="sidebar-quiet">{t.inbox.loading}</p>
        ) : inbox.isError ? (
          <div className="sidebar-quiet" role="alert">
            <p>{t.inbox.loadFailed}</p>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => void inbox.refetch()}
            >
              {t.inbox.retry}
            </button>
          </div>
        ) : inbox.data.length === 0 ? (
          <p className="sidebar-quiet inbox-zero">{t.inbox.zero}</p>
        ) : (
          <ul className="task-list">
            {inbox.data.map((task) => (
              <li key={task.id} className="task-row">
                <Icon name="circle" />
                <span className="task-row-title">{task.title}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </nav>
  );
}
