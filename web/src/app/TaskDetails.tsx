import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { t } from '@/i18n/en';
import { matrixPlacesOf } from '@/lib/matrix';
import { matrixDataQuery } from '@/lib/matrixRecords';
import { boardPlacesOf } from '@/lib/boards';
import type { Project, Task } from '@/lib/tasks';

import { TaskBlockers } from './TaskBlockers';
import { DueDateMenu } from './TaskDueDate';
import { TaskPeriod } from './TaskPeriod';
import { RepeatRow, type OpenRepeat } from './TaskRepeat';
import { useBoardData } from './useBoardData';

export function TaskDetails({
  task,
  project,
  dueDateControl,
  onOpenRepeat,
  onAddBlocker,
  onProjectClick,
}: {
  task: Task;
  project: Project | undefined;
  onProjectClick?: () => void;
  onAddBlocker?: (trigger: HTMLButtonElement) => void;
  dueDateControl?: ReactNode;
  onOpenRepeat?: OpenRepeat;
}): React.JSX.Element {
  return (
    <DisclosureSection variant="context" className="task-details" title={t.details.title}>
      <dl className="task-details-assignment">
        <div>
          <dt>{t.details.area}</dt>
          <dd>{task.area ? t.areaFilter.options[task.area] : t.move.unassigned}</dd>
        </div>
        {project ? (
          <div>
            <dt>{t.details.project}</dt>
            <dd>
              <Link
                to="/projects/$projectId"
                params={{ projectId: project.id }}
                onClick={onProjectClick}
              >
                <ProjectSymbol symbol={project.symbol} />
                {project.name}
              </Link>
            </dd>
          </div>
        ) : null}
        {task.project ? <CardPlaces task={task} /> : null}
      </dl>
      {task.project ? <TaskPeriod key={task.id} task={task} /> : null}
      {dueDateControl ?? <DueDateMenu task={task} />}
      {task.status === 'open' && task.due_date ? (
        <>
          <RepeatRow task={task} setting="field" onOpen={onOpenRepeat} />
          {task.repeat ? <RepeatRow task={task} setting="show" onOpen={onOpenRepeat} /> : null}
        </>
      ) : null}
      {task.project ? <TaskBlockers task={task} onAddBlocker={onAddBlocker} /> : null}
    </DisclosureSection>
  );
}

function CardPlaces({ task }: { task: Task }): React.JSX.Element[] {
  const places = boardPlacesOf(useBoardData(), task);
  const data = useQuery({ ...matrixDataQuery, staleTime: Infinity });
  const matrices = matrixPlacesOf(data.isSuccess ? data.data : undefined, task);
  return [
    ...places.map(({ board, column }) => (
      <div key={board.id} className="task-details-boards">
        <dt>{t.details.board}</dt>
        <dd>{t.boards.place(board.name, column.name)}</dd>
      </div>
    )),
    ...matrices.map(({ matrix, quadrant }) => (
      <div key={'matrix-' + matrix.id} className="task-details-boards">
        <dt>{t.boards.tools.matrix.name}</dt>
        <dd>{t.boards.place(matrix.name, t.boards.quadrants[quadrant])}</dd>
      </div>
    )),
  ];
}
