import { Icon } from './Icon';

/** The surrounding control owns the hit area, label and motion. */
export function TaskCheck({ done }: { done: boolean }): React.JSX.Element {
  return (
    <span className="check-box" data-done={done || undefined} aria-hidden="true">
      {done ? <Icon name="check" /> : null}
    </span>
  );
}
