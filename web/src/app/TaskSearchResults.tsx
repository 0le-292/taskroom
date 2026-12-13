import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { t } from '@/i18n/en';
import { taskSearchQuery, type Project } from '@/lib/tasks';

import { TaskRow } from './TaskRow';

export function TaskSearchResults({
  term,
  selectedId,
  projects,
}: {
  term: string;
  selectedId: string | undefined;
  projects: ReadonlyMap<string, Project>;
}): React.JSX.Element {
  const [requestedTerm, setRequestedTerm] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setRequestedTerm(term), 200);
    return () => window.clearTimeout(timer);
  }, [term]);

  const ready = term === requestedTerm;
  const results = useQuery({ ...taskSearchQuery(term), enabled: ready });

  return (
    <section className="sidebar-section task-search-results" aria-label={t.search.results}>
      {!ready || results.isPending ? (
        <p className="sidebar-quiet" role="status">
          {t.inbox.loading}
        </p>
      ) : results.isError ? (
        <div className="sidebar-quiet" role="alert">
          <p>{t.search.failed}</p>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void results.refetch()}
          >
            {t.inbox.retry}
          </button>
        </div>
      ) : results.data.length === 0 ? (
        <p className="sidebar-quiet" role="status">
          {t.search.empty}
        </p>
      ) : (
        <ul className="task-list">
          {results.data.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              selected={task.id === selectedId}
              project={projects.get(task.project)}
              showStatus
            />
          ))}
        </ul>
      )}
    </section>
  );
}
