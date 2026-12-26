import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import { useLeaveMotion } from './motion';

/**
 * Aufklappmenue mit Ausloeser (App menu, Menue "…" der Task). Oeffnet per Klick, setzt den Fokus
 * auf den ersten Eintrag, schliesst bei Klick daneben, Esc (Fokus zurueck zum Ausloeser) und nach
 * der Wahl eines Eintrags.
 */
export function Menu({
  className,
  align = 'start',
  panelRole = 'menu',
  panelLabel,
  preventDismiss = false,
  trigger,
  triggerClassName,
  triggerLabel,
  triggerDescriptionId,
  children,
}: {
  className?: string;
  align?: 'start' | 'end';
  panelRole?: 'menu' | 'region';
  /** Name des Bereichs bei `region`; ohne Angabe wie der Auslöser. */
  panelLabel?: string;
  preventDismiss?: boolean;
  trigger: ReactNode;
  triggerClassName: string;
  triggerLabel: string;
  triggerDescriptionId?: string;
  /** Eintraege; `close` schliesst das Menue. */
  children: (close: (restoreFocus?: boolean) => void) => ReactNode;
}): React.JSX.Element {
  const [state, setState] = useState<'closed' | 'open' | 'restore-focus'>('closed');
  const open = state === 'open';
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (state === 'restore-focus') {
      triggerRef.current?.focus();
    } else if (state === 'open') {
      const firstAction = panelRole === 'menu' ? '[role="menuitem"]' : 'input, .menu-item';
      panelRef.current?.querySelector<HTMLElement>(firstAction)?.focus();
    }
  }, [state, panelRole]);

  useEffect(() => {
    if (!open || preventDismiss) {
      return;
    }

    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) {
        setState('closed');
      }
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        setState('restore-focus');
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, preventDismiss]);

  return (
    <div
      className={['menu-root', className].filter(Boolean).join(' ')}
      ref={rootRef}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (!preventDismiss) setState('restore-focus');
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-describedby={triggerDescriptionId}
        aria-haspopup={panelRole === 'menu' ? 'menu' : undefined}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (!preventDismiss) setState(open ? 'closed' : 'open');
        }}
      >
        {trigger}
      </button>
      {open ? (
        <MenuPanel
          id={menuId}
          panelRef={panelRef}
          align={align}
          role={panelRole}
          label={panelRole === 'region' ? (panelLabel ?? triggerLabel) : undefined}
        >
          {children((restoreFocus) => setState(restoreFocus ? 'restore-focus' : 'closed'))}
        </MenuPanel>
      ) : null}
    </div>
  );
}

function MenuPanel({
  id,
  panelRef,
  align,
  role,
  label,
  children,
}: {
  id: string;
  panelRef: RefObject<HTMLDivElement | null>;
  align: 'start' | 'end';
  role: 'menu' | 'region';
  label: string | undefined;
  children: ReactNode;
}): React.JSX.Element {
  useLeaveMotion(panelRef);
  return (
    <div
      id={id}
      ref={panelRef}
      className="menu"
      data-align={align}
      data-menu-panel
      role={role}
      aria-label={label}
    >
      {children}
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
