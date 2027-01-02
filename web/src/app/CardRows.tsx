import { Fragment } from 'react';

import type { ChecklistItem } from '@/lib/checklist';

import { BoardCard } from './BoardCard';
import type { CardGroup } from './cardSlots';
import type { useCardDrag } from './useCardDrag';

export function CardRows({
  cards,
  drop,
  slot,
  groups,
  phone,
  start,
  selected,
  setSelected,
  checklists,
  hasWaitingColumn,
  removeLabel,
}: CardGroup &
  ReturnType<typeof useCardDrag> & {
    groups: readonly CardGroup[];
    phone: boolean;
    selected: string | undefined;
    setSelected: (id: string) => void;
    checklists: readonly ChecklistItem[];
    hasWaitingColumn: boolean;
    removeLabel: string;
  }) {
  const gap =
    !phone && drop?.slot === slot.id ? (
      <li className="board-drop" aria-hidden="true" style={{ height: drop.height }} />
    ) : null;
  return (
    <>
      {cards.map(({ card, task }) => (
        <Fragment key={card.id}>
          {drop?.before === card.id ? gap : null}
          <BoardCard
            card={card}
            current={slot.id}
            groups={groups}
            phone={phone}
            onStart={phone ? undefined : (event) => start(event, card, slot.id)}
            selected={task.id === selected}
            onOpen={() => setSelected(task.id)}
            task={task}
            checklists={checklists}
            hasWaitingColumn={hasWaitingColumn}
            removeLabel={removeLabel}
          />
        </Fragment>
      ))}
      {!drop?.before ? gap : null}
    </>
  );
}
