import { useId } from 'react';

/** Ein Abschnitt der Settings: Name und die Wahl als Schaltflächen in einer Reihe (DESIGN.md 5.1). */
export function ChoiceSetting<T extends string>({
  title,
  hint,
  values,
  labels,
  pictures,
  chosen,
  onChoose,
  children,
  className = '',
}: {
  title: string;
  hint?: string | undefined;
  values: readonly T[];
  labels: Record<T, string>;
  /** Kleines Bild vor dem Namen. */
  pictures?: Record<T, string>;
  chosen: T;
  onChoose: (value: T) => void;
  children?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  const labelId = useId();
  return (
    <div className={`setting ${className}`} role="group" aria-labelledby={labelId}>
      <h2 id={labelId}>{title}</h2>
      {hint ? <p>{hint}</p> : null}
      <div className="setting-choices">
        {values.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === chosen}
            onClick={() => onChoose(value)}
          >
            {pictures ? <img src={pictures[value]} alt="" /> : null}
            {labels[value]}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
