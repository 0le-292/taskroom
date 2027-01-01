import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Bewegung als Antwort auf eine eigene Aktion (DESIGN.md 5.1). Hier steht nur, wann sich etwas bewegt;
 * wie und wie lange, bestimmen app.css (`[data-motion]`) und die Design-Werte. Läuft dort nichts, etwa bei
 * „weniger Bewegung“ oder weil das Element nicht zu sehen ist, ist die Bewegung sofort zu Ende.
 */

/**
 * Startet die Bewegung `name`. `done` kommt nach ihrem Ende, mit derselben Funktion zum Aufräumen, die auch
 * zurückkommt; wird vorher aufgeräumt, kommt `done` nicht mehr.
 */
export function playMotion(
  element: HTMLElement,
  name: string,
  done: (clear: () => void) => void,
): () => void {
  let active = true;
  function clear(): void {
    active = false;
    delete element.dataset.motion;
    element.style.removeProperty('--motion-height');
  }

  // Measured first: the motion itself may start at height 0.
  element.style.setProperty('--motion-height', `${element.offsetHeight}px`);
  element.dataset.motion = name;
  // Missing in the test environment.
  const animations = (element as Partial<HTMLElement>).getAnimations
    ? element.getAnimations({ subtree: true })
    : [];
  if (animations.length === 0) {
    done(clear);
  } else {
    // An animation that is cancelled, because its element gets hidden, has ended as well.
    void Promise.allSettled(animations.map(({ finished }) => finished)).then(() => {
      if (active) done(clear);
    });
  }
  return clear;
}

/** Was Bedienung und Vorleseprogramme finden könnten. */
const handles = [
  'id',
  'role',
  'aria-modal',
  'aria-label',
  'aria-labelledby',
  'data-testid',
  'data-menu-panel',
];

function makeInert(element: HTMLElement): void {
  for (const part of [element, ...element.querySelectorAll('*')]) {
    for (const handle of handles) part.removeAttribute(handle);
  }
  element.setAttribute('inert', '');
  element.setAttribute('aria-hidden', 'true');
}

/**
 * Lässt Menüs, Sheets, Dialoge und Toasts weich verschwinden. Für die App sind sie beim Schließen sofort
 * weg; das entfernte Element steht nur noch als Bild da, unbedienbar und ohne Namen.
 */
export function useLeaveMotion(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = ref.current;
    // Opened again before the picture of the last time was gone.
    for (const sibling of element?.parentElement?.querySelectorAll(':scope > [inert]') ?? []) {
      if (sibling !== element && sibling.className === element?.className) sibling.remove();
    }
    return () => {
      const parent = element?.parentElement;
      if (!element || !parent) return;
      const { className, scrollTop } = element;
      // React takes the element out right after this cleanup.
      queueMicrotask(() => {
        const replaced = [...parent.children].some((child) => child.className === className);
        if (element.isConnected || !parent.isConnected || replaced) return;
        parent.append(element);
        element.scrollTop = scrollTop;
        showLeaving(element);
      });
    };
  }, [ref]);
}

function showLeaving(picture: HTMLElement): void {
  makeInert(picture);
  playMotion(picture, 'leaving', () => picture.remove());
}

/**
 * Wie `useLeaveMotion`, aber für Elemente, die unten bündig übereinander stehen: Jedes blendet an seinem Platz
 * aus, und was darüber steht, gleitet an seinen neuen.
 */
export function useStackMotion(
  ref: RefObject<HTMLElement | null>,
  stack: readonly unknown[],
): void {
  const shown = useRef<number>(undefined);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const before = shown.current;
    shown.current = heightAbove(element);
    if (before === undefined || before === shown.current) return;
    element.style.setProperty('--stack-shift', `${shown.current - before}px`);
    return playMotion(element, 'moving', (clear) => clear());
  }, [ref, stack]);

  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      const parent = element?.parentElement;
      if (!element || !parent) return;
      const bottom = heightAbove(element);
      const width = element.offsetWidth;
      // React takes the element out right after this cleanup.
      queueMicrotask(() => {
        if (element.isConnected || !parent.isConnected) return;
        element.style.bottom = `${bottom}px`;
        element.style.width = `${width}px`;
        // First in the region, so that the others glide over it.
        parent.prepend(element);
        showLeaving(element);
      });
    };
  }, [ref]);
}

/** How far above the lower edge of its region an element stands, without any motion still running. */
function heightAbove(element: HTMLElement): number {
  const region = element.parentElement;
  return region ? region.clientHeight - element.offsetTop - element.offsetHeight : 0;
}

/** Bewegt ein Element, das der Nutzer gerade selbst geöffnet hat. */
export function useOpenMotion(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    if (ref.current) return playMotion(ref.current, 'opening', (clear) => clear());
  }, [ref]);
}

/**
 * Bewegt einen Umschalter (Haken, Stern), sobald `state` nach einem Druck auf ihn wechselt. Die
 * zurückgegebene Funktion gehört in den Klick; ohne sie kam die Änderung woanders her. `isOwn` sagt beim
 * Wechsel, ob der Druck noch gilt: Ist das Speichern gescheitert, ändert vielleicht erst später ein anderes
 * Gerät den Zustand.
 */
export function useToggleMotion(
  ref: RefObject<HTMLElement | null>,
  state: boolean,
  names: { on: string; off?: string },
  isOwn: () => boolean = () => true,
): () => void {
  const stillOwn = useEffectEvent(isOwn);
  const asked = useRef(false);
  const name = state ? names.on : names.off;
  const shown = useRef(state);
  useLayoutEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    if (!asked.current) return;
    asked.current = false;
    if (ref.current && name !== undefined && stillOwn()) {
      return playMotion(ref.current, name, (clear) => clear());
    }
  }, [ref, state, name]);
  return () => {
    asked.current = true;
  };
}

// Drawer removes its portal, including the parent that useLeaveMotion would need.
export function leaveSheet(viewport: HTMLElement): void {
  const popup = viewport.querySelector<HTMLElement>('.dialog');
  if (!popup) return;
  const picture = viewport.cloneNode(true) as HTMLElement;
  const sheet = picture.querySelector<HTMLElement>('.dialog')!;
  const scrollTop = popup.scrollTop;
  sheet.style.transform = getComputedStyle(popup).transform;
  queueMicrotask(() => {
    if (viewport.isConnected || document.querySelector('.dialog-scrim:not([inert])')) return;
    document.body.append(picture);
    sheet.scrollTop = scrollTop;
    showLeaving(picture);
  });
}
