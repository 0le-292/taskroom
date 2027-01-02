import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode, RefObject } from 'react';

import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import type { ChecklistItem } from '@/lib/checklist';
import type { Project, Task } from '@/lib/tasks';

import { useBlockerContext } from './blockerContext';
import { BoardTask } from './TaskView';

/** What every Project tool gets from the Project view. */
export interface ToolViewProps {
  project: Project;
  phone: boolean;
  /** Connects the view with its tab. */
  panelId: string;
  tabId: string;
}

/** The frame of a Board, Matrix or Timeline: below its tab, with what could not be loaded, and the open task beside it. */
export function ToolPanel({
  project,
  phone,
  panelId,
  tabId,
  className = 'project-board',
  panel,
  current,
  close,
  done,
  checklists,
  children,
}: ToolViewProps & {
  className?: string;
  panel: RefObject<HTMLDivElement | null>;
  /** The open task. On the phone it has a page of its own. */
  current: Task | undefined;
  close: () => void;
  /** Only if the view needs them. */
  done?: UseQueryResult<Task[]>;
  checklists?: UseQueryResult<ChecklistItem[]>;
  children: ReactNode;
}): React.JSX.Element {
  const { workset, pairs } = useBlockerContext();
  const reads = [
    { query: workset, message: t.inbox.loadFailed },
    { query: done, message: t.projects.doneLoadFailed },
    { query: pairs, message: t.blockers.loadFailed },
    { query: checklists, message: t.checklist.loadFailed },
  ];
  return (
    <>
      <div ref={panel} className={className} id={panelId} role="tabpanel" aria-labelledby={tabId}>
        {reads.map(({ query, message }) =>
          query?.isError ? (
            <LoadError
              key={message}
              className="board-feedback"
              message={message}
              retry={() => void query.refetch()}
            />
          ) : null,
        )}
        {children}
      </div>
      {!phone && current ? (
        <BoardTask key={current.id} task={current} project={project} onClose={close} />
      ) : null}
    </>
  );
}
