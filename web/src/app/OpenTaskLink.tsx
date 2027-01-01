import { Link } from '@tanstack/react-router';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import type { Task } from '@/lib/tasks';

/**
 * Opens a task of a Project tool: beside it at the PC, on its own screen on the phone. A new tab and the like
 * still work as on any link.
 */
export function OpenTaskLink({
  task,
  phone,
  selected,
  onOpen,
  children,
  ...props
}: {
  task: Task;
  phone: boolean;
  selected: boolean;
  onOpen: () => void;
  children: ReactNode;
} & Pick<
  ComponentPropsWithoutRef<'a'>,
  'className' | 'title' | 'tabIndex' | 'aria-label' | 'onPointerDown'
>): React.JSX.Element {
  return (
    <Link
      {...props}
      data-open-task
      draggable={false}
      to="/tasks/$taskId"
      params={{ taskId: task.id }}
      search={{ fromProject: task.project }}
      aria-current={selected || undefined}
      onClick={(event) => {
        if (
          phone ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onOpen();
      }}
    >
      {children}
    </Link>
  );
}
