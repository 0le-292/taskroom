import { useId, useRef, useState, type ReactNode, type Ref } from 'react';

import { Icon } from './Icon';
import { useLeaveMotion, useOpenMotion } from './motion';

/**
 * Aufklappabschnitt: ein Knopf mit Titel und Pfeil, darunter der Inhalt, solange er offen ist.
 * Beginnt zugeklappt. `variant` ist die Form: Bei den Gruppen der Sidebar und Done in der Project view
 * (`sidebar`) ist der Titel eine Überschrift mit Pfeil links, und der Abschnitt trägt seinen Namen; im
 * Context (`context`) steht der Pfeil rechts.
 */
export function DisclosureSection({
  variant,
  className,
  title,
  icon,
  count,
  toggleLabel,
  toggleRef,
  children,
}: {
  variant: 'sidebar' | 'context';
  className: string;
  title: string;
  icon?: ReactNode;
  count?: number | undefined;
  /** Name des Knopfs, wenn Titel und Anzahl dafür nicht reichen. */
  toggleLabel?: string | undefined;
  toggleRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const inSidebar = variant === 'sidebar';
  const toggle = (
    <button
      ref={toggleRef}
      type="button"
      className={inSidebar ? 'task-group-toggle' : 'menu-item context-section-toggle'}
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
    <section className={className} aria-label={inSidebar ? title : undefined}>
      {inSidebar ? <h2 className="disclosure-heading">{toggle}</h2> : toggle}
      {open ? <DisclosureContent id={contentId}>{children}</DisclosureContent> : null}
    </section>
  );
}

/** Entsteht nur durch einen Klick auf den Abschnitt, bewegt sich also nie beim Laden. */
export function DisclosureContent({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}): React.JSX.Element {
  const content = useRef<HTMLDivElement>(null);
  useOpenMotion(content);
  useLeaveMotion(content);
  return (
    <div ref={content} id={id} className="disclosure-content">
      {children}
    </div>
  );
}
