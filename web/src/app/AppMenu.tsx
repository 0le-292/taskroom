import { useEffect, useId, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { logout } from '@/lib/auth';

/**
 * App menu (GLOSSARY.md): oeffnet sich ueber die Taskroom-Kennung oben links. In M1.1 nur
 * Sign out; Trash kommt mit M1.2, Settings mit der ersten echten Einstellung.
 */
export function AppMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const first = rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus();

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
    <div className="app-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="brand"
        aria-label={t.appMenu.open}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="logo" />
        <span className="brand-name">{t.appName}</span>
      </button>
      {open ? (
        <div id={menuId} className="menu" role="menu">
          <button type="button" role="menuitem" className="menu-item" onClick={logout}>
            <Icon name="signOut" />
            <span>{t.appMenu.signOut}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
