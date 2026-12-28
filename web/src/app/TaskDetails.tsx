import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { t } from '@/i18n/en';
import { boardDataQuery } from '@/lib/boardRecords';
import { boardPlacesOf } from '@/lib/boards';
import type { Project, Task } from '@/lib/tasks';

import { TaskBlockers } from './TaskBlockers';
import { DueDateMenu } from './TaskDueDate';
import { useBoardUpdates } from './useBoardUpdates';

export function TaskDetails({
  task,
  project,
  dueDateControl,
  onAddBlocker,
}: {
  task: Task;
  project: Project | undefined;
  onAddBlocker?: (trigger: HTMLButtonElement) => void;
  dueDateControl?: ReactNode;
}): React.JSX.Element {
  return (
    <DisclosureSection variant="context" className="task-details" title={t.details.title}>
      {task.area || task.project ? (
        <dl className="task-details-assignment">
          {task.area ? (
            <div data-area={task.area}>
              <dt>{t.details.area}</dt>
              <dd>
                <span className="color-dot" aria-hidden="true" />
                {t.areaFilter.options[task.area]}
              </dd>
            </div>
          ) : null}
          {project ? (
            <div>
              <dt>{t.details.project}</dt>
              <dd>
                <span
                  className="color-dot"
                  style={{ backgroundColor: `var(--project-${project.color})` }}
                  aria-hidden="true"
                />
                {project.name}
              </dd>
            </div>
          ) : null}
          {task.project ? <BoardPlaces task={task} /> : null}
        </dl>
      ) : null}
      {dueDateControl ?? <DueDateMenu task={task} />}
      {task.project ? <TaskBlockers task={task} onAddBlocker={onAddBlocker} /> : null}
    </DisclosureSection>
  );
}

function BoardPlaces({ task }: { task: Task }): React.JSX.Element | null {
  const boards = useQuery(boardDataQuery);
  useBoardUpdates('details');
  const places = boardPlacesOf(boards.isSuccess ? boards.data : undefined, task);
  if (!places.length) return null;
  return (
    <div className="task-details-boards">
      <dt>{t.details.board}</dt>
      {places.map(({ board, column }) => (
        <dd key={board.id}>{t.boards.place(board.name, column.name)}</dd>
      ))}
    </div>
  );
}
