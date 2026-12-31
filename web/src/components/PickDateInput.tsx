import { t } from '@/i18n/en';
import { formatDate, parsePickedDate } from '@/lib/format';

import { Icon } from './Icon';

export function PickDateInput({
  value,
  min,
  describedBy,
  invalid,
  disabled,
  onChange,
}: {
  value: string;
  min: string;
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
        aria-label={t.move.pickDate}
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
          aria-label={t.move.calendar}
          min={min}
          value={parsePickedDate(value) ?? ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value ? formatDate(event.target.value) : '')}
        />
      </span>
    </div>
  );
}
