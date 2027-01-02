import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

/** What dragging cards and periods with the mouse has in common. */

/** Less than this is a click. */
const HOLD_DISTANCE = 5;

/** What one drag shows and does. */
export interface MouseDrag {
  /** Every movement once it is more than a click, and once more on release. */
  follow: (pointer: PointerEvent) => void;
  /** Released after a drag that was not cancelled. `clear` is not called, so the result can stay until the server answers. */
  drop: () => void;
  /** Takes back what `follow` has shown. Also called if it has not shown anything, or more than once. */
  clear: () => void;
  /** `Esc` cancels unless this returns false. */
  escape?: (key: KeyboardEvent) => boolean;
}

/**
 * Starts a drag and ends the one before. Aborting the result cancels it, and its `signal` ends any further listeners.
 * Leaving the view cancels as well.
 */
export function useMouseDrag(): (event: ReactPointerEvent, drag: MouseDrag) => AbortController {
  const current = useRef<AbortController>(undefined);
  useEffect(() => () => current.current?.abort(), []);
  return (event, drag) => {
    current.current?.abort();
    return (current.current = dragWithMouse(event, drag));
  };
}

function dragWithMouse(
  { pointerId, clientX, clientY }: ReactPointerEvent,
  { follow, drop, clear, escape }: MouseDrag,
): AbortController {
  const controller = new AbortController();
  const { signal } = controller;
  let held = false;
  let escaped = false;
  let dropped = false;
  const cancel = () => controller.abort();
  signal.addEventListener('abort', () => {
    if (!dropped) clear();
  });

  function move(pointer: PointerEvent): void {
    if (pointer.pointerId !== pointerId || escaped) return;
    const distance = Math.hypot(pointer.clientX - clientX, pointer.clientY - clientY);
    if (!held && distance < HOLD_DISTANCE) return;
    follow(pointer);
    held ||= !signal.aborted;
  }

  window.addEventListener('pointermove', move, { signal });
  window.addEventListener(
    'pointerup',
    (pointer) => {
      if (pointer.pointerId !== pointerId) return;
      // After a quick movement the browser may report only where it ended.
      move(pointer);
      if (held) swallowClick();
      dropped = held && !escaped && !signal.aborted;
      controller.abort();
      if (dropped) drop();
    },
    { signal },
  );
  preventMarking(signal);
  window.addEventListener('pointercancel', cancel, { signal });
  window.addEventListener('blur', cancel, { signal });
  window.addEventListener(
    'keydown',
    (key) => {
      if (key.key !== 'Escape' || escape?.(key) === false) return;
      // Keep listening for the release: after a drag it is still no click.
      escaped = true;
      clear();
    },
    { signal },
  );
  return controller;
}

/** The mouse was released over a link or a button, but this was no click. */
function swallowClick(): void {
  const prevent = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', prevent, { once: true, capture: true });
  setTimeout(() => window.removeEventListener('click', prevent, true), 0);
}

/** Safari would mark text on the way, drag that text at the next attempt and end ours. */
function preventMarking(signal: AbortSignal): void {
  for (const own of ['selectstart', 'dragstart']) {
    window.addEventListener(own, (event) => event.preventDefault(), { signal });
  }
}

/** How far to scroll while the mouse is this near to an edge, negative towards the start. */
export function edgeSpeed(position: number, min: number, max: number, edge: number): number {
  return (Math.max(0, position - max + edge) - Math.max(0, min + edge - position)) / 2;
}

/** The size of the area at an edge that scrolls. */
export const edgeSize = (element: Element) =>
  parseFloat(getComputedStyle(element).getPropertyValue('--size-control'));
