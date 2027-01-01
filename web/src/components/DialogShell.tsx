import { Drawer } from '@base-ui/react/drawer';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { usePhoneLayout } from './phoneLayout';
import { useLeaveMotion, leaveSheet } from './motion';

/**
 * Die gemeinsame Dialoghuelle, uebernommen aus Life OS (b9da192,
 * `DialogHuelle.tsx`), mit englischen Namen und Design-Werten statt Tailwind-Klassen.
 * Unter 900 px liegt der Inhalt im Drawer von Base UI und laesst sich wegwischen (#138);
 * Schleier, Tab-Reihenfolge und Fokusrueckgabe bleiben auch dort bei dieser Huelle.
 *
 * Herkunft in Life OS: Phase 17, D2c, N7.
 *
 * Abgeleitet aus dem Erfassen-Dialog (Muster M4) und nach Regelblatt „Dialog“
 * und „Schleier“ (Freigabe 5). Sie traegt **nur** die aeussere Huelle: Portal,
 * Schleier, Rahmen, Titel als Beschriftung und Fokusfuehrung. Inhalt,
 * Schreiblogik und Riegel bleiben beim Aufrufer.
 *
 * Verbindlich:
 *
 *  - **Portal** an `document.body` (Portal-Regel, D1c/J-11): Glasflaechen mit
 *    `backdrop-filter` sperrten feste Elemente sonst ein.
 *  - `role="dialog"`, `aria-modal="true"`, Beschriftung ueber den Titel.
 *  - **Fokus beim Oeffnen in den Dialog** — auf das erste bedienbare Element,
 *    sofern der Aufrufer ihn nicht selbst schon hineingesetzt hat.
 *  - **Fokusfalle:** Tab und Shift+Tab bleiben im Dialog.
 *  - **Escape** und ein Druck auf den Schleier schliessen ueber `onClose`.
 *  - **Fokusrueckgabe** an das ausloesende Element — nur wenn der Fokus beim
 *    Schliessen verloren ist; eine eigene Fokusfuehrung des Aufrufers geht vor.
 *    Liegt beim Oeffnen kein Fokus auf einem Element, ist das Ziel das
 *    bedienbare Element des Klicks, der das Popup geoeffnet hat (Rueckfallziel,
 *    S15, B-17-22): WebKit und Safari am iPhone fokussieren einen Knopf beim
 *    Anklicken nicht.
 *  - Am iPhone liegt der Dialog **unter der Safe Area**.
 */

const FOKUSSIERBAR =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Das Rueckfallziel der Fokusrueckgabe (S15, B-17-22): das naechstgelegene
 * bedienbare Element des **letzten** Klicks.
 *
 * WebKit setzt — wie Safari am iPhone — beim Anklicken eines Knopfs keinen
 * Fokus darauf. Oeffnet der Klick ein Popup, steht `document.activeElement`
 * dann auf `document.body`, und die Rueckgabe haette kein Ziel.
 *
 * **Genau ein** Zuhoererpaar am `document`, in der Capture-Phase — es laeuft
 * damit vor jedem Klickhandler des Aufrufers, also bevor das Popup rendert:
 *
 *  - `click` haelt `closest(FOKUSSIERBAR)` des Ziels fest; ein Klick ohne
 *    bedienbares Element leert die Spur.
 *  - `keydown` leert die Spur: ein Popup, das per Taste oeffnet (etwa Taste C),
 *    erhaelt nie ein altes Klickziel.
 *
 * Eingerichtet wird **beim Laden des Moduls**, nicht beim ersten Aufruf des
 * Hooks — sonst ginge der Klick, der das erste Popup oeffnet, verloren. Die Spur
 * haengt unter einem globalen Symbol am `document`: auch ein erneut geladenes
 * Modul (Vite-HMR, `vi.resetModules`) findet sie und richtet nichts ein zweites
 * Mal ein. Kein Timer, kein Zeitvergleich.
 */
interface KlickSpur {
  ziel: HTMLElement | null;
}

const KLICK_SPUR = Symbol.for('taskroom.dialogShell.klickSpur');

function klickSpur(): KlickSpur | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const dok = document as Document & { [KLICK_SPUR]?: KlickSpur };
  const vorhanden = dok[KLICK_SPUR];
  if (vorhanden !== undefined) {
    return vorhanden;
  }
  const spur: KlickSpur = { ziel: null };
  dok[KLICK_SPUR] = spur;
  document.addEventListener(
    'click',
    (event) => {
      const ziel = event.target;
      spur.ziel = ziel instanceof Element ? ziel.closest<HTMLElement>(FOKUSSIERBAR) : null;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      spur.ziel = null;
    },
    true,
  );
  return spur;
}

klickSpur();

/** Liest das Rueckfallziel und verbraucht es — danach ist die Spur leer. */
function rueckfallzielVerbrauchen(): HTMLElement | null {
  const spur = klickSpur();
  if (spur === null) {
    return null;
  }
  const ziel = spur.ziel;
  spur.ziel = null;
  return ziel;
}

/**
 * Gibt den Fokus beim Demontieren an das Element zurueck, das ihn beim
 * Einhaengen hatte — **nur** wenn er dann verloren ist (`document.body`) und
 * das Element noch im Dokument steht. Hat der Aufrufer den Fokus inzwischen
 * selbst gesetzt, bleibt er dort. Kein Timer: die Rueckgabe geschieht in der
 * Aufraeumphase des Effekts, nach dem Entfernen aus dem DOM.
 *
 * Das Element wird **einmalig beim ersten Rendern** festgehalten (Initialisierer
 * von `useState`), nicht in einem Effekt. Unter `StrictMode` laeuft ein Effekt
 * beim Einhaengen ein zweites Mal — dann haette die Huelle den Fokus schon an
 * sich gezogen, und `vorher` waere ein Element, das beim Schliessen nicht mehr
 * existiert (J-32, Befund D2c2). Der Zustand uebersteht den simulierten
 * Neueinhaengevorgang unveraendert.
 *
 * Steht beim Einhaengen kein Element im Fokus, gilt das Rueckfallziel des
 * letzten Klicks (S15, B-17-22; siehe `klickSpur`). Es wird bei jedem
 * Einhaengen gelesen und dabei verbraucht. `StrictMode` ruft den Initialisierer doppelt auf und verwirft das
 * zweite Ergebnis; das erste — mit dem Ziel — bleibt der Zustand.
 */
export function useFokusRueckgabe(): void {
  const [vorher] = useState<HTMLElement | null>(() => {
    // Immer verbraucht, auch wenn ein Element den Fokus hat: sonst bliebe ein
    // altes Klickziel fuer ein spaeteres Popup liegen.
    const rueckfall = rueckfallzielVerbrauchen();
    const aktiv = document.activeElement;
    return aktiv instanceof HTMLElement && aktiv !== document.body ? aktiv : rueckfall;
  });

  useEffect(() => {
    return () => {
      const aktiv = document.activeElement;
      if (vorher?.isConnected === true && (aktiv === null || aktiv === document.body)) {
        vorher.focus();
      }
    };
  }, [vorher]);
}

export function DialogShell({
  title,
  titleId,
  testid,
  scrimClassName,
  fitVisualViewport,
  preventDismiss = false,
  preventSwipe = false,
  onSwipe,
  onClose,
  children,
}: {
  title: string;
  /** Die `id` des Titels — Ziel von `aria-labelledby`. */
  titleId: string;
  testid: string | undefined;
  scrimClassName?: string | undefined;
  /** Was Wegwischen schliesst, wenn es mehr ist als `onClose`. */
  onSwipe?: (() => void) | undefined;
  /** Speichert gerade: weder Wischen noch `Esc` noch Tippen daneben schliesst. */
  preventDismiss?: boolean | undefined;
  /** Nur Wischen ist gesperrt. */
  preventSwipe?: boolean | undefined;
  fitVisualViewport?: boolean | undefined;
  onClose: () => void;
  children: ReactNode;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  useFokusRueckgabe();
  useLeaveMotion(scrimRef);

  const phone = usePhoneLayout();
  useLayoutEffect(() => {
    if (fitVisualViewport && scrimRef.current) return fitViewport(scrimRef.current);
  }, [fitVisualViewport, phone]);

  useEffect(() => {
    firstTarget(dialogRef.current)?.focus();
  }, []);

  function dismiss(): void {
    if (!preventDismiss) onClose();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    // Fokusfalle.
    const root = dialogRef.current;
    if (root === null) {
      return;
    }
    const items = [...root.querySelectorAll<HTMLElement>(FOKUSSIERBAR)].filter(
      (item) => item.closest('[hidden]') === null,
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (first === undefined || last === undefined) {
      return;
    }
    const active = document.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const className =
    scrimClassName === undefined ? 'dialog-scrim' : `dialog-scrim ${scrimClassName}`;
  if (phone) {
    const swipeable = !preventDismiss && !preventSwipe;
    // Keep DialogShell in charge of the scrim and Tab order, as on desktop.
    return (
      <Drawer.Root
        modal={false}
        disablePointerDismissal
        open
        onOpenChange={(open, details) => {
          if (open) return;
          // The caller can keep the sheet open, e.g. to go back one page.
          if (details.reason === 'swipe') {
            if (swipeable) (onSwipe ?? onClose)();
            else details.cancel();
          } else {
            details.cancel();
            dismiss();
          }
        }}
      >
        <Drawer.Portal>
          <SheetViewport onClose={dismiss} className={className} fit={!!fitVisualViewport}>
            <Drawer.Popup
              className="dialog"
              data-testid={testid}
              aria-modal="true"
              aria-labelledby={titleId}
              onKeyDown={(event) => {
                if (event.key === 'Tab') onKeyDown(event);
              }}
              data-base-ui-swipe-ignore={swipeable ? undefined : ''}
              initialFocus={() => firstTarget(dialogRef.current) ?? false}
              ref={dialogRef}
              finalFocus={false}
            >
              <Drawer.Title id={titleId} className="dialog-title">
                {title}
              </Drawer.Title>
              {children}
            </Drawer.Popup>
          </SheetViewport>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return createPortal(
    // Schleier; am iPhone unter der Safe Area. Aussehen in `app.css` (`.dialog-*`).
    <div
      ref={scrimRef}
      className={className}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          dismiss();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testid}
        className="dialog"
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="dialog-title">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** The first element to focus, unless the caller has already put the focus inside. */
function firstTarget(root: HTMLElement | null): HTMLElement | null {
  if (!root || root.contains(document.activeElement)) return null;
  return root.querySelector<HTMLElement>(FOKUSSIERBAR);
}

// The portal mounts after DialogShell. Measure and take the leaving picture inside it.
function SheetViewport({
  onClose,
  className,
  fit,
  children,
}: {
  className: string;
  onClose: () => void;
  fit: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    // Opened again before the picture of the last sheet was gone.
    for (const picture of document.querySelectorAll('body > .dialog-scrim[inert]'))
      picture.remove();
    const clear = fit ? fitViewport(viewport) : undefined;
    return () => {
      leaveSheet(viewport);
      clear?.();
    };
  }, [fit]);
  return (
    <Drawer.Viewport
      ref={ref}
      className={className}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </Drawer.Viewport>
  );
}

function fitViewport(scrim: HTMLDivElement) {
  const viewport = window.visualViewport;

  if (!viewport) return;

  const fit = () => {
    scrim.style.setProperty('--sheet-viewport-top', `${viewport.offsetTop}px`);
    scrim.style.setProperty('--sheet-viewport-height', `${viewport.height}px`);
  };
  fit();
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  return () => {
    viewport.removeEventListener('resize', fit);
    viewport.removeEventListener('scroll', fit);
    scrim.style.removeProperty('--sheet-viewport-top');
    scrim.style.removeProperty('--sheet-viewport-height');
  };
}
