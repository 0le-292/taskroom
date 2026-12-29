import { Icon, type IconName } from '@/components/Icon';
import type { ColumnSets } from '@/lib/boards';

const columnIcons = {
  in_progress: 'circleHalf',
  waiting: 'hourglass',
  done: 'circleCheck',
} satisfies Record<string, IconName>;

export function ColumnIcon({ sets }: { sets: ColumnSets }) {
  return sets ? (
    <Icon name={columnIcons[sets]} />
  ) : (
    <span className="board-column-icon-space" aria-hidden="true" />
  );
}
