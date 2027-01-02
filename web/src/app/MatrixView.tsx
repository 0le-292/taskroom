import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import { matrixQuadrantsOf, type Matrix, type MatrixData } from '@/lib/matrix';
import { openChecklistsQuery } from '@/lib/checklistItems';
import type { Project } from '@/lib/tasks';
import { BoardAddTask } from './BoardAddTask';
import { CardRows, useOpenCard } from './CardRows';
import { useBlockerContext } from './blockerContext';
import { BoardTask } from './TaskView';
import { useCardDrag } from './useCardDrag';

export function MatrixView({
  matrix,
  data,
  project,
  phone,
  panelId,
  tabId,
}: {
  matrix: Matrix;
  data: MatrixData;
  project: Project;
  phone: boolean;
  panelId: string;
  tabId: string;
}) {
  const { tasks, workset, pairs } = useBlockerContext();
  const checklists = useQuery(openChecklistsQuery);
  const latest = matrixQuadrantsOf(data, tasks, matrix.id).map(({ quadrant, cards }) => ({
    column: { id: quadrant, sets: '' as const, name: t.boards.quadrants[quadrant] },
    cards,
  }));
  const placed = new Set(
    data.cards.filter((card) => card.matrix === matrix.id).map((card) => card.task),
  );
  // Keep the drop targets still while other devices update the query cache.
  const [held, setHeld] = useState<typeof latest>();
  const columns = held ?? latest;
  const { panel, selected, setSelected, current, close } = useOpenCard(
    // A completed task leaves the matrix but stays open beside it, as on a board.
    tasks.filter(
      (task) => !task.deleted_at && task.project === matrix.project && placed.has(task.id),
    ),
  );
  const { start, drop } = useCardDrag(columns, (active) => setHeld(active ? latest : undefined));
  const errors = [
    { query: workset, message: t.inbox.loadFailed },
    { query: pairs, message: t.blockers.loadFailed },
    { query: checklists, message: t.checklist.loadFailed },
  ];
  return (
    <>
      <div
        className="project-board"
        ref={panel}
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId}
      >
        {errors.map(({ query, message }) =>
          query.isError ? (
            <LoadError
              key={message}
              className="board-feedback"
              message={message}
              retry={() => void query.refetch()}
            />
          ) : null,
        )}
        <div className="board-columns matrix-grid">
          {columns.map(({ column, cards }) => {
            const preview = !phone && drop?.column === column.id;
            return (
              <section
                className="colored-block matrix-quadrant"
                data-column={column.id}
                key={column.id}
                aria-label={column.name}
              >
                <header>
                  <h2>{column.name}</h2>
                  <span>{t.boards.explanations[column.id]}</span>
                </header>
                {cards.length || preview ? (
                  <ul className="board-cards">
                    <CardRows
                      cards={cards}
                      column={column}
                      columns={columns}
                      drop={drop}
                      phone={phone}
                      start={start}
                      selected={selected}
                      setSelected={setSelected}
                      checklists={checklists.data ?? []}
                      hasWaitingColumn={false}
                    />
                  </ul>
                ) : null}
                <BoardAddTask board={matrix} data={data} column={column} phone={phone} />
              </section>
            );
          })}
        </div>
      </div>
      {!phone && current ? (
        <BoardTask key={current.id} task={current} project={project} onClose={close} />
      ) : null}
    </>
  );
}
