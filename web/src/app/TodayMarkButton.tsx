import { useRef } from 'react';

import { Icon } from '@/components/Icon';
import { useToggleMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import type { Task } from '@/lib/tasks';
import { canMarkToday, showsTodayMark } from '@/lib/workset';

import { ownChange } from './ownChanges';
import { setTodayMark } from './taskCommands';

export function TodayMarkButton({
  task,
  blocked,
  iconOnly = false,
}: {
  task: Task;
  blocked: boolean;
  iconOnly?: boolean;
}): React.JSX.Element | null {
  const button = useRef<HTMLButtonElement>(null);
  const marked = showsTodayMark(task, blocked);
  const expectMotion = useToggleMotion(
    button,
    marked,
    { on: 'popped' },
    () => ownChange(task.id) !== undefined,
  );
  if (!canMarkToday(task, blocked)) {
    return null;
  }

  return (
    <button
      ref={button}
      type="button"
      className={`today-mark ${iconOnly ? 'icon-button' : 'button button-quiet'}`}
      aria-label={iconOnly ? t.task.todayForTask(task.title) : undefined}
      aria-pressed={marked}
      title={iconOnly ? t.task.today : undefined}
      onClick={() => {
        expectMotion();
        void setTodayMark(task.id, !marked);
      }}
    >
      <Icon name="star" />
      {iconOnly ? null : <span>{t.task.today}</span>}
    </button>
  );
}
