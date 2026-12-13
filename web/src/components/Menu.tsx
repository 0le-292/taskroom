import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Aufklappmenue mit Ausloeser (App menu, Menue "…" der Task). Oeffnet per Klick, setzt den Fokus
 * auf den ersten Eintrag, schliesst bei Klick daneben, Esc (Fokus zurueck zum Ausloeser) und nach
 * der Wahl eines Eintrags.
 */
export function Menu({
  className,
  align = 'start',
  trigger,
  triggerClassName,
  triggerLabel,
  children,
}: {
  className?: string;
  align?: 'start' | 'end';
  trigger: ReactNode;
  triggerClassName: string;
  triggerLabel: string;
  /** Eintraege; `close` schliesst das Menue. */
  children: (close: () => void) => ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={['menu-root', className].filter(Boolean).join(' ')} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
      </button>
      {open ? (
        <div id={menuId} className="menu" data-align={align} role="menu">
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

export function MenuItem({
  icon,
  label,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  onSelect: () => void;
}): React.JSX.Element {
  return (
    <button type="button" role="menuitem" className="menu-item" onClick={onSelect}>
      {icon}
      <span>{label}</span>
    </button>
  );
}
