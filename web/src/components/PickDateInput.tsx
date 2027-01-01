import { t } from '@/i18n/en';
import { formatDate, parsePickedDate } from '@/lib/format';

import { Icon } from './Icon';

export function PickDateInput({
  label = t.move.pickDate,
  calendarLabel = t.move.calendar,
  first = false,
  value,
  min,
  describedBy,
  invalid,
  disabled,
  onChange,
}: {
  label?: string;
  calendarLabel?: string;
  /** Gets the focus when its menu opens. */
  first?: boolean;
  value: string;
  min?: string;
  describedBy: string;
  invalid: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}): React.JSX.Element {
  return (
    <div className="pick-date-input">
      <input
        className="input"
        type="text"
        data-menu-focus={first || undefined}
        aria-label={label}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        placeholder={t.move.datePlaceholder}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="button button-secondary pick-date-calendar">
        <Icon name="calendar" />
        <input
          type="date"
          aria-label={calendarLabel}
          min={min}
          value={parsePickedDate(value) ?? ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value ? formatDate(event.target.value) : '')}
        />
      </span>
    </div>
  );
}
