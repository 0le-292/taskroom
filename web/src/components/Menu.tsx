import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { ActionSheet } from './ActionSheet';
import { Icon } from './Icon';
import { useLeaveMotion } from './motion';

const SheetMenu = createContext(false);

/**
 * Aufklappmenue mit Ausloeser (App menu, Menue "…" der Task). Oeffnet per Klick, setzt den Fokus
 * auf den ersten Eintrag, schliesst bei Klick daneben, Esc (Fokus zurueck zum Ausloeser) und nach
 * der Wahl eines Eintrags.
 */
export function Menu({
  className,
  align = 'start',
  floating = false,
  sheet = false,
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
  /** Escape a scroll container, anchoring the menu to the trigger in the viewport. */
  floating?: boolean;
  sheet?: boolean;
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
      triggerRef.current?.focus({ preventScroll: floating });
    } else if (state === 'open' && !sheet) {
      const firstAction =
        panelRole === 'menu' ? '[role^="menuitem"]:not(:disabled)' : 'input, .menu-item';
      const target =
        panelRef.current?.querySelector<HTMLElement>('[data-menu-focus]') ??
        panelRef.current?.querySelector<HTMLElement>(firstAction);
      target?.focus({ preventScroll: floating });
    }
  }, [state, panelRole, floating, sheet]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const button = triggerRef.current;
    if (sheet || !floating || !open || !panel || !button) return;
    const anchor = button.getBoundingClientRect();
    const left = align === 'end' ? anchor.right - panel.offsetWidth : anchor.left;
    const placement = anchor.bottom + panel.offsetHeight > window.innerHeight;
    const top = placement ? anchor.top - panel.offsetHeight : anchor.bottom;
    panel.style.setProperty('--menu-anchor-x', `${left}px`);
    panel.style.setProperty('--menu-anchor-y', `${top}px`);
    panel.style.setProperty('--menu-measured-width', `${panel.offsetWidth}px`);
    panel.dataset.above = String(placement);

    function dismiss(event: Event): void {
      if (!(event.target instanceof Node && panel?.contains(event.target))) {
        setState(panel?.contains(document.activeElement) ? 'restore-focus' : 'closed');
      }
    }
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [align, floating, open, sheet]);

  useEffect(() => {
    if (!open || preventDismiss || sheet) {
      return;
    }

    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) {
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
  }, [open, preventDismiss, sheet]);

  function close(restoreFocus?: boolean): void {
    setState(restoreFocus ? 'restore-focus' : 'closed');
  }

  const panel =
    open && !sheet ? (
      <MenuPanel
        id={menuId}
        panelRef={panelRef}
        align={align}
        floating={floating}
        role={panelRole}
        label={panelLabel ?? (floating || panelRole === 'region' ? triggerLabel : undefined)}
      >
        {children(close)}
      </MenuPanel>
    ) : null;

  return (
    <div
      className={['menu-root', className].filter(Boolean).join(' ')}
      ref={rootRef}
      onKeyDown={(event) => {
        if (sheet) return;
        if (open && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (!preventDismiss) setState('restore-focus');
        } else if (open && panelRole === 'menu' && /^Arrow(Up|Down)$/.test(event.key)) {
          const items = [
            ...(panelRef.current?.querySelectorAll<HTMLButtonElement>(
              '[role^="menuitem"]:not(:disabled)',
            ) ?? []),
          ];
          if (items.length === 0) return;
          event.preventDefault();
          const index = items.indexOf(document.activeElement as HTMLButtonElement);
          const next =
            index === -1
              ? event.key === 'ArrowDown'
                ? 0
                : items.length - 1
              : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-describedby={triggerDescriptionId}
        aria-haspopup={sheet ? 'dialog' : panelRole === 'menu' ? 'menu' : undefined}
        aria-expanded={open}
        aria-controls={open && !sheet ? menuId : undefined}
        onClick={() => {
          if (!preventDismiss) setState(open ? 'closed' : 'open');
        }}
      >
        {trigger}
      </button>
      {open && sheet ? (
        <ActionSheet
          preventDismiss={preventDismiss}
          title={panelLabel ?? triggerLabel}
          onClose={() => close(true)}
        >
          <div className="sheet-menu">
            <SheetMenu.Provider value>{children(close)}</SheetMenu.Provider>
          </div>
        </ActionSheet>
      ) : null}
      {floating && panel ? createPortal(panel, document.body) : panel}
    </div>
  );
}

function MenuPanel({
  id,
  panelRef,
  align,
  floating,
  role,
  label,
  children,
}: {
  id: string;
  panelRef: RefObject<HTMLDivElement | null>;
  align: 'start' | 'end';
  floating: boolean;
  role: 'menu' | 'region';
  label: string | undefined;
  children: ReactNode;
}): React.JSX.Element {
  useLeaveMotion(panelRef);
  return (
    <div
      id={id}
      ref={panelRef}
      className={floating ? 'menu menu-floating' : 'menu'}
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
  description,
  unavailable,
  checked,
  danger,
  onSelect,
}: {
  icon?: ReactNode;
  label: string;
  description?: string;
  unavailable?: string | undefined;
  checked?: boolean;
  danger?: boolean;
  onSelect: () => void;
}): React.JSX.Element {
  const reasonId = useId();
  const sheet = useContext(SheetMenu);
  return (
    <button
      type="button"
      role={sheet ? undefined : checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={sheet ? undefined : checked}
      aria-pressed={sheet ? checked : undefined}
      aria-disabled={unavailable ? true : undefined}
      aria-label={unavailable || description ? label : undefined}
      aria-describedby={unavailable || description ? reasonId : undefined}
      className="menu-item"
      data-danger={danger ? true : undefined}
      onClick={() => {
        if (!unavailable) onSelect();
      }}
    >
      {icon}
      <span
        className={
          description
            ? 'tool-choice menu-item-with-reason'
            : unavailable
              ? 'menu-item-with-reason'
              : undefined
        }
      >
        {label}
        {unavailable || description ? (
          <small id={reasonId}>{unavailable ?? description}</small>
        ) : null}
      </span>
      {checked ? <Icon name="check" /> : null}
    </button>
  );
}
