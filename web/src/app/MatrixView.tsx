import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { t } from '@/i18n/en';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { matrixQuadrantsOf, type Matrix, type MatrixData } from '@/lib/matrix';

import { useBlockerContext } from './blockerContext';
import { CardRows } from './CardRows';
import { MatrixAddTask } from './MatrixAddTask';
import { ToolPanel, type ToolViewProps } from './ToolPanel';
import { useCardDrag } from './useCardDrag';
import { useTaskBeside } from './useTaskBeside';

export function MatrixView({
  matrix,
  data,
  ...frame
}: ToolViewProps & { matrix: Matrix; data: MatrixData }): React.JSX.Element {
  const { phone } = frame;
  const { tasks } = useBlockerContext();
  const checklists = useQuery(openChecklistsQuery);
  const latest = matrixQuadrantsOf(data, tasks, matrix.id).map(({ quadrant, cards }) => ({
    slot: { id: quadrant, sets: '' as const, name: t.boards.quadrants[quadrant] },
    cards,
  }));
  const placed = new Set(
    data.cards.filter((card) => card.matrix === matrix.id).map((card) => card.task),
  );
  // Keep the drop targets still while other devices update the query cache.
  const [held, setHeld] = useState<typeof latest>();
  const quadrants = held ?? latest;
  const { selected, setSelected, ...beside } = useTaskBeside(
    // A completed task leaves the matrix but stays open beside it, as on a board.
    tasks.filter(
      (task) => !task.deleted_at && task.project === matrix.project && placed.has(task.id),
    ),
  );
  const { start, drop } = useCardDrag(quadrants, {
    stacked: true,
    onHold: (active) => setHeld(active ? latest : undefined),
  });
  return (
    <ToolPanel {...frame} {...beside} checklists={checklists}>
      <div className="board-columns matrix-grid">
        {quadrants.map(({ slot, cards }) => {
          const preview = !phone && drop?.slot === slot.id;
          return (
            <section
              className="colored-block matrix-quadrant"
              data-slot={slot.id}
              key={slot.id}
              aria-label={slot.name}
            >
              <header>
                <h2>{slot.name}</h2>
                <span>{t.boards.explanations[slot.id]}</span>
              </header>
              {cards.length || preview ? (
                <ul className="board-cards">
                  <CardRows
                    cards={cards}
                    slot={slot}
                    groups={quadrants}
                    drop={drop}
                    phone={phone}
                    start={start}
                    selected={selected}
                    setSelected={setSelected}
                    checklists={checklists.data ?? []}
                    hasWaitingColumn={false}
                    removeLabel={t.boards.removeMatrixCard}
                  />
                </ul>
              ) : null}
              <MatrixAddTask matrix={matrix} data={data} quadrant={slot.id} phone={phone} />
            </section>
          );
        })}
      </div>
    </ToolPanel>
  );
}
