import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import type { Task } from '@/lib/tasks';
import { canMarkToday, showsTodayMark } from '@/lib/workset';

import { setTodayMark } from './taskCommands';

export function TodayMarkButton({
  task,
  iconOnly = false,
}: {
  task: Task;
  iconOnly?: boolean;
}): React.JSX.Element | null {
  if (!canMarkToday(task)) {
    return null;
  }
  const marked = showsTodayMark(task);

  return (
    <button
      type="button"
      className={`today-mark ${iconOnly ? 'icon-button' : 'button button-quiet'}`}
      aria-label={iconOnly ? t.task.todayForTask(task.title) : undefined}
      aria-pressed={marked}
      title={iconOnly ? t.task.today : undefined}
      onClick={() => void setTodayMark(task.id, !marked)}
    >
      <Icon name="star" />
      {iconOnly ? null : <span>{t.task.today}</span>}
    </button>
  );
}
