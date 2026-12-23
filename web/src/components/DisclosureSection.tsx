import { useId, useState, type ReactNode, type Ref } from 'react';

import { Icon } from './Icon';

/**
 * Aufklappabschnitt: ein Knopf mit Titel und Pfeil, darunter der Inhalt, solange er offen ist.
 * Beginnt zugeklappt. Als Gruppe der Sidebar (`heading`) steht der Pfeil links, sonst rechts.
 */
export function DisclosureSection({
  className,
  title,
  icon,
  count,
  heading = false,
  toggleLabel,
  toggleRef,
  children,
}: {
  className: string;
  title: string;
  icon?: ReactNode;
  count?: number | undefined;
  /** Titel als Überschrift; der Abschnitt trägt dann seinen Namen. */
  heading?: boolean;
  /** Name des Knopfs, wenn Titel und Anzahl dafür nicht reichen. */
  toggleLabel?: string | undefined;
  toggleRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const toggle = (
    <button
      ref={toggleRef}
      type="button"
      className={heading ? 'task-group-toggle' : 'menu-item'}
      aria-controls={open ? contentId : undefined}
      aria-expanded={open}
      aria-label={toggleLabel}
      onClick={() => setOpen((value) => !value)}
    >
      {icon}
      <span className="section-heading-label">{title}</span>
      {count === undefined ? null : <span className="count">{count.toLocaleString('de-DE')}</span>}
      <span className="chevron" data-open={open || undefined}>
        <Icon name="chevronRight" />
      </span>
    </button>
  );

  return (
    <section className={className} aria-label={heading ? title : undefined}>
      {heading ? <h2 className="disclosure-heading">{toggle}</h2> : toggle}
      {open ? <div id={contentId}>{children}</div> : null}
    </section>
  );
}
