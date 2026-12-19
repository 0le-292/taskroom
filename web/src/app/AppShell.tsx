import { Outlet, useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

import { berlinToday } from '@/lib/format';
import type { AreaFilter } from '@/lib/workset';

import { AreaFilterContext, readAreaFilter, saveAreaFilter } from './areaFilter';
import { BerlinDayContext } from './berlinDay';
import { CaptureDialog } from './CaptureDialog';
import { Sidebar } from './Sidebar';
import { ToastBar } from './ToastBar';

/** Tippt der Nutzer gerade in ein Feld? Dann ist N ein Buchstabe, kein Kurzbefehl. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * Grundaufbau nach dem Anmelden. Am PC: Sidebar links, Task view bzw. Trash in der Mitte. Unter
 * 900 px ist die Sidebar der Startbildschirm; Task view und Trash sind eigene Bildschirme.
 */
export function AppShell(): React.JSX.Element {
  const [capturing, setCapturing] = useState(false);
  const [day, setDay] = useState(() => berlinToday(new Date()));
  const [areaFilter, setAreaFilter] = useState(readAreaFilter);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const screen = pathname === '/' ? 'list' : 'detail';

  function chooseAreaFilter(filter: AreaFilter): void {
    setAreaFilter(filter);
    saveAreaFilter(filter);
  }

  useEffect(() => {
    const minute = 60_000;
    function schedule(now: number): number {
      // Align to the minute boundary so the label changes at Berlin midnight.
      return window.setTimeout(refresh, minute - (now % minute));
    }

    function refresh(): void {
      const now = new Date();
      setDay(berlinToday(now));
      window.clearTimeout(timer);
      timer = schedule(now.getTime());
    }

    let timer = schedule(Date.now());
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  // Taste N oeffnet das Erfassen (Spec M1, User Story 5), nicht beim Tippen und nicht mit
  // Steuertasten.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (
        event.key.toLowerCase() !== 'n' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        isTyping(event.target) ||
        document.querySelector('[role="dialog"], [data-menu-panel]') !== null
      ) {
        return;
      }
      event.preventDefault();
      setCapturing(true);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <AreaFilterContext value={areaFilter}>
      <BerlinDayContext value={day}>
        <div className="shell" data-screen={screen}>
          <Sidebar onCapture={() => setCapturing(true)} onAreaFilterChange={chooseAreaFilter} />
          <Outlet />
          <ToastBar />
          {capturing ? <CaptureDialog onClose={() => setCapturing(false)} /> : null}
        </div>
      </BerlinDayContext>
    </AreaFilterContext>
  );
}

/** Mitte am PC, solange keine Task gewaehlt ist. Am iPhone unsichtbar (Startbildschirm). */
export function EmptyView(): React.JSX.Element {
  return <main className="task-view" aria-hidden="true" />;
}
