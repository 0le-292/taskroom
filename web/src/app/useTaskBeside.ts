import { useEffect, useRef, useState } from 'react';

import type { Task } from '@/lib/tasks';

/**
 * The Task open beside a Board, Matrix or Timeline at the PC.
 *
 * `tasks`: everything with a place here, even if it is hidden. Losing the place closes the task.
 */
export function useTaskBeside(tasks: readonly Task[]) {
  const [selected, setSelected] = useState<string>();
  const current = tasks.find(({ id }) => id === selected);
  const panel = useRef<HTMLDivElement>(null);
  function close() {
    panel.current?.querySelector<HTMLAnchorElement>('[data-open-task][aria-current]')?.focus();
    setSelected(undefined);
  }
  if (selected && !current) setSelected(undefined);
  useEffect(() => {
    if (!selected) return;
    function dismiss(event: KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        !document.querySelector('[role="dialog"], [data-menu-panel], [data-held]')
      )
        close();
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [selected]);

  return { panel, selected, setSelected, current, close };
}
