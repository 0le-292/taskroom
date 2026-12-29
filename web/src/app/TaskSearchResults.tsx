import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { t } from '@/i18n/en';
import { taskSearchQuery, type Project } from '@/lib/tasks';

import { useBoardUpdates } from './useBoardUpdates';
import { TaskList } from './TaskList';

export function TaskSearchResults({
  term,
  selectedId,
  projects,
}: {
  term: string;
  selectedId: string | undefined;
  projects: ReadonlyMap<string, Project>;
}): React.JSX.Element {
  useBoardUpdates('list');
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
        <TaskList
          key={term}
          tasks={tasks}
          selectedId={selectedId}
          projectOf={(task) => projects.get(task.project)}
          showStatus
        />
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
