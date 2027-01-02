import { matrixChoicesOf, type Matrix, type MatrixData, type Quadrant } from '@/lib/matrix';
import { createMatrixCard } from '@/lib/matrixRecords';

import { AddCard } from './AddCard';
import { refreshMatrixCards, saveMatrixCards } from './cardCommands';

export function MatrixAddTask({
  matrix,
  data,
  quadrant,
  phone,
}: {
  matrix: Matrix;
  data: MatrixData;
  quadrant: Quadrant;
  phone: boolean;
}): React.JSX.Element {
  return (
    <AddCard
      project={matrix.project}
      draftKey={['matrix-draft', matrix.id, quadrant]}
      choicesOf={(tasks, search) => matrixChoicesOf(data, tasks, matrix.id, search)}
      save={(id, task) =>
        saveMatrixCards(matrix.id, () => createMatrixCard(id, task, matrix.id, quadrant))
      }
      refresh={refreshMatrixCards}
      phone={phone}
    />
  );
}
