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
  const tasks = ready ? results.data : undefined;

  return (
    <section className="sidebar-section" aria-label={t.search.results}>
      {!ready || results.isPending ? (
        <p className="sidebar-quiet" role="status">
          {t.inbox.loading}
        </p>
      ) : tasks?.length === 0 && !results.isError ? (
        <p className="sidebar-quiet" role="status">
          {t.search.empty}
        </p>
      ) : tasks?.length ? (
        <ul className="task-list">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              selected={task.id === selectedId}
              project={projects.get(task.project)}
              showStatus
            />
          ))}
        </ul>
      ) : null}
      {ready && results.isError ? (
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
      ) : null}
    </section>
  );
}
