/**
 * Wechsel zwischen den Bildschirmen am iPhone (DESIGN.md 5.1): tiefer hinein von rechts, zurück von links.
 * Beim Laden bewegt sich nichts, und die Zurück-Geste des Browsers bringt ihre eigene Bewegung mit.
 */
export interface Screen {
  pathname: string;
  motion: 'forward' | 'back' | undefined;
}

function depthOf(pathname: string): number {
  if (pathname === '/') return 0;
  if (pathname.startsWith('/tasks/')) return 3;
  return pathname.startsWith('/projects/') ? 2 : 1;
}

/** `own`: über einen Knopf oder Link in Taskroom, nicht über die Geste oder Taste des Browsers. */
export function nextScreen(screen: Screen, pathname: string, own: boolean): Screen {
  if (pathname === screen.pathname) return screen;
  const deeper = depthOf(pathname) - depthOf(screen.pathname);
  if (!own) return { pathname, motion: undefined };
  if (deeper === 0) return { pathname, motion: screen.motion };
  return { pathname, motion: deeper > 0 ? 'forward' : 'back' };
}
