/** WEGWERF-MUSTER. Versuch 1: dieselben Sheets wie DialogShell, aber mit Base UI Drawer. */
import { Drawer } from '@base-ui/react/drawer';
import { useLayoutEffect, useRef, type ComponentProps } from 'react';

import { useFokusRueckgabe, type DialogShell } from '@/components/DialogShell';
import { playMotion } from '@/components/motion';

/**
 * Die App nimmt ein geschlossenes Sheet sofort weg (DESIGN.md 5.1), Base UI will es dagegen selbst
 * ausblenden und räumt seinen Rahmen später ab als React. `useLeaveMotion` der App passt deshalb
 * nicht; hier gleitet stattdessen ein unbedienbares Abbild hinaus.
 */
function LeaveMotion(): React.JSX.Element {
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = marker.current;
    const portal = mark?.closest<HTMLElement>('.drawer-portal');
    if (!mark || !portal) return;
    return () => {
      const picture = portal.cloneNode(true) as HTMLElement;
      const scrollTop = portal.querySelector('.dialog')?.scrollTop ?? 0;
      queueMicrotask(() => {
        // StrictMode räumt zur Probe auf, ohne etwas wegzunehmen.
        if (mark.isConnected) return;
        for (const part of picture.querySelectorAll('*')) {
          for (const name of ['id', 'role', 'aria-modal', 'aria-labelledby', 'data-testid']) {
            part.removeAttribute(name);
          }
        }
        picture.setAttribute('inert', '');
        picture.setAttribute('aria-hidden', 'true');
        document.body.append(picture);
        const dialog = picture.querySelector('.dialog');
        if (dialog) dialog.scrollTop = scrollTop;
        playMotion(picture, 'leaving', () => picture.remove());
      });
    };
  }, []);
  return <span ref={marker} hidden />;
}

/** Damit das weggenommene Sheet dort weitergleitet, wo der Finger es losgelassen hat. */
function merkeStand(popup: HTMLElement | null): void {
  if (!popup) return;
  const { f } = new DOMMatrixReadOnly(getComputedStyle(popup).transform);
  popup.style.setProperty('--drawer-leave-from', `${f}px`);
  setTimeout(() => popup.style.removeProperty('--drawer-leave-from'), 600);
}

export function DrawerShell({
  title,
  titleId,
  testid,
  scrimClassName,
  onClose,
  children,
}: ComponentProps<typeof DialogShell>): React.JSX.Element {
  const popup = useRef<HTMLDivElement>(null);
  // Base UI merkt sich nur das Element im Fokus; Safari gibt einem angetippten Knopf aber keinen.
  useFokusRueckgabe();
  return (
    <Drawer.Root
      open
      swipeDirection="down"
      onOpenChange={(open) => {
        // Nimmt die App das Sheet daraufhin nicht weg (gesperrt oder eine Seite zurück), stellt
        // Base UI es von selbst wieder hin.
        if (open) return;
        merkeStand(popup.current);
        onClose();
      }}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal className="drawer-portal">
          <Drawer.Backdrop className="drawer-backdrop" />
          <Drawer.Viewport className={`dialog-scrim drawer-viewport ${scrimClassName ?? ''}`}>
            <Drawer.Popup
              ref={popup}
              className="dialog"
              data-testid={testid}
              aria-labelledby={titleId}
              initialFocus={() =>
                popup.current?.contains(document.activeElement)
                  ? false
                  : (popup.current?.querySelector<HTMLElement>('button, input') ?? true)
              }
            >
              <LeaveMotion />
              <h2 id={titleId} className="dialog-title">
                {title}
              </h2>
              {children}
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
