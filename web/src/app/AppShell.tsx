import { useQuery } from '@tanstack/react-query';
import { Outlet, useRouter, useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

import { blockedByQuery } from '@/lib/blockedBy';
import { berlinToday } from '@/lib/format';
import { worksetQuery } from '@/lib/tasks';
import type { AreaFilter } from '@/lib/workset';

import { AreaFilterContext, readAreaFilter, saveAreaFilter } from './areaFilter';
import { BerlinDayContext } from './berlinDay';
import { BlockerContext } from './blockerContext';
import { CaptureDialog } from './CaptureDialog';
import { nextScreen, type Screen } from './screenMotion';
import { Sidebar } from './Sidebar';
import { ToastBar } from './ToastBar';
import { useBoardUpdates } from './useBoardUpdates';

/** Tippt der Nutzer gerade in ein Feld? Dann ist N ein Buchstabe, kein Kurzbefehl. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/** Wohin sich ein neuer Bildschirm am iPhone bewegt (screenMotion.ts). */
function useScreenMotion(pathname: string): { motion: Screen['motion']; onEnd: () => void } {
  const { history } = useRouter();
  const [own, setOwn] = useState(true);
  useEffect(
    () =>
      history.subscribe(({ action }) =>
        setOwn(action.type === 'PUSH' || action.type === 'REPLACE'),
      ),
    [history],
  );
  const [shown, setShown] = useState<Screen>({ pathname, motion: undefined });
  const next = nextScreen(shown, pathname, own);
  if (next !== shown) setShown(next);
  return {
    motion: next.motion,
    onEnd: () => setShown((current) => ({ ...current, motion: undefined })),
  };
}

/**
 * Grundaufbau nach dem Anmelden. Am PC: Sidebar links, Task view bzw. Trash in der Mitte. Unter
 * 900 px ist die Sidebar der Startbildschirm; Task view und Trash sind eigene Bildschirme.
 */
export function AppShell(): React.JSX.Element {
  // The Inbox, search results and project tabs share one subscription.
  useBoardUpdates('list');
  const workset = useQuery(worksetQuery);
  const pairs = useQuery(blockedByQuery);
  const [capturing, setCapturing] = useState(false);
  const [day, setDay] = useState(() => berlinToday(new Date()));
  const [areaFilter, setAreaFilter] = useState(readAreaFilter);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const screen = pathname === '/' ? 'list' : 'detail';
  const { motion, onEnd } = useScreenMotion(pathname);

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
        <BlockerContext value={{ workset, pairs }}>
          <div
            className="shell"
            data-screen={screen}
            data-screen-motion={motion}
            onAnimationEnd={({ animationName }) => {
              // Otherwise it would start again with everything that appears on this screen later.
              if (animationName === 'screen-in') onEnd();
            }}
          >
            <Sidebar onCapture={() => setCapturing(true)} onAreaFilterChange={chooseAreaFilter} />
            <Outlet />
            <ToastBar />
            {capturing ? <CaptureDialog onClose={() => setCapturing(false)} /> : null}
          </div>
        </BlockerContext>
      </BerlinDayContext>
    </AreaFilterContext>
  );
}

/** Mitte am PC, solange keine Task gewaehlt ist. Am iPhone unsichtbar (Startbildschirm). */
export function EmptyView(): React.JSX.Element {
  return <main className="task-view" aria-hidden="true" />;
}
