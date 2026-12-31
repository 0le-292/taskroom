import type { ReactNode } from 'react';

import type { Project, Task } from '@/lib/tasks';

import { TaskRow } from './TaskRow';
import { useBoardData } from './useBoardData';
import { useListRows } from './useListRows';

/** Liste von Aufgabenzeilen (DESIGN.md 8.2) mit Bewegung bei eigenen Aktionen. */
export function TaskList({
  tasks,
  className = 'task-list',
  selectedId,
  projectOf,
  fromProject,
  showStatus = false,
  preview = false,
  empty = null,
}: {
  tasks: readonly Task[];
  className?: string;
  selectedId?: string | undefined;
  projectOf: (task: Task) => Project | undefined;
  fromProject?: string;
  showStatus?: boolean;
  preview?: boolean;
  /** Steht an der Stelle der Liste, sobald auch die letzte Zeile hinausgegangen ist. */
  empty?: ReactNode;
}): React.JSX.Element {
  const { rows, settle } = useListRows(tasks);
  const boards = useBoardData(tasks.some((task) => task.project !== '' && task.status === 'open'));
  if (rows.length === 0) return <>{empty}</>;
  return (
    <ul className={className}>
      {rows.map(({ task, phase }) => (
        <TaskRow
          key={task.id}
          task={task}
          boards={boards}
          phase={phase}
          onSettled={() => settle(task.id)}
          selected={task.id === selectedId}
          project={projectOf(task)}
          showStatus={showStatus}
          preview={preview}
          {...(fromProject === undefined ? {} : { fromProject })}
        />
      ))}
    </ul>
  );
}
