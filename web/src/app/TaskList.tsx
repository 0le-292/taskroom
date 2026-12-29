import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { boardDataQuery } from '@/lib/boardRecords';
import type { Project, Task } from '@/lib/tasks';

import { TaskRow } from './TaskRow';
import { useListRows } from './useListRows';

/** Liste von Aufgabenzeilen (DESIGN.md 8.2) mit Bewegung bei eigenen Aktionen. */
export function TaskList({
  tasks,
  className = 'task-list',
  selectedId,
  projectOf,
  fromProject,
  showStatus = false,
  empty = null,
}: {
  tasks: readonly Task[];
  className?: string;
  selectedId?: string | undefined;
  projectOf: (task: Task) => Project | undefined;
  fromProject?: string;
  showStatus?: boolean;
  /** Steht an der Stelle der Liste, sobald auch die letzte Zeile hinausgegangen ist. */
  empty?: ReactNode;
}): React.JSX.Element {
  const { rows, settle } = useListRows(tasks);
  const boards = useQuery({
    ...boardDataQuery,
    enabled: showStatus || fromProject !== undefined,
    refetchOnMount: false,
  });
  if (rows.length === 0) return <>{empty}</>;
  return (
    <ul className={className}>
      {rows.map(({ task, phase }) => (
        <TaskRow
          key={task.id}
          task={task}
          boards={boards.isSuccess ? boards.data : undefined}
          phase={phase}
          onSettled={() => settle(task.id)}
          selected={task.id === selectedId}
          project={projectOf(task)}
          showStatus={showStatus}
          {...(fromProject === undefined ? {} : { fromProject })}
        />
      ))}
    </ul>
  );
}
