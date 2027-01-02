import { createCard } from '@/lib/boardRecords';
import { addTaskChoicesOf, type Board, type BoardData, type Column } from '@/lib/boards';

import { AddCard } from './AddCard';
import { refreshCards, saveCards } from './cardCommands';

export function BoardAddTask({
  board,
  data,
  column,
  phone,
}: {
  board: Board;
  data: BoardData;
  column: Pick<Column, 'id'>;
  phone: boolean;
}): React.JSX.Element {
  return (
    <AddCard
      project={board.project}
      draftKey={['board-draft', column.id]}
      choicesOf={(tasks, search) => addTaskChoicesOf(data, tasks, board.id, search)}
      save={(id, task) => saveCards(board.id, () => createCard(id, task, column.id))}
      refresh={refreshCards}
      phone={phone}
    />
  );
}
