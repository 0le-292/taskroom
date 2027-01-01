import { Fragment, useEffect, useRef, useState } from 'react';
import type { ChecklistItem } from '@/lib/checklist';
import type { Task } from '@/lib/tasks';

import { BoardCard } from './BoardCard';
import type { useCardDrag, CardGroup } from './useCardDrag';

/** `tasks`: everything with a place here, even if its card is hidden. Losing the place closes the task. */
export function useOpenCard(tasks: readonly Task[]) {
  const [selected, setSelected] = useState<string>();
  const current = tasks.find(({ id }) => id === selected);
  const panel = useRef<HTMLDivElement>(null);
  function close() {
    panel.current?.querySelector<HTMLAnchorElement>('.board-card-link[aria-current]')?.focus();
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

export function CardRows({
  cards,
  drop,
  column,
  columns,
  phone,
  start,
  selected,
  setSelected,
  checklists,
  hasWaitingColumn,
}: CardGroup &
  ReturnType<typeof useCardDrag> & {
    columns: CardGroup[];
    phone: boolean;
    selected: string | undefined;
    setSelected: (id: string) => void;
    checklists: readonly ChecklistItem[];
    hasWaitingColumn: boolean;
  }) {
  const gap =
    !phone && drop?.column === column.id ? (
      <li className="board-drop" aria-hidden="true" style={{ height: drop.height }} />
    ) : null;
  return (
    <>
      {cards.map(({ card, task }) => (
        <Fragment key={card.id}>
          {drop?.before === card.id ? gap : null}
          <BoardCard
            card={card}
            current={column.id}
            columns={columns}
            phone={phone}
            onStart={phone ? undefined : (event) => start(event, card, column.id)}
            selected={task.id === selected}
            onOpen={() => setSelected(task.id)}
            task={task}
            checklists={checklists}
            hasWaitingColumn={hasWaitingColumn}
          />
        </Fragment>
      ))}
      {!drop?.before ? gap : null}
    </>
  );
}
