import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import type { Task } from '@/lib/tasks';
import { addDays, draggedDays, type PeriodDays, type PeriodGrab } from '@/lib/timeline';

/** `task` is missing for a new one. */
export type TaskGrab = PeriodGrab & { task?: Task };
export type StartPeriodDrag = (event: ReactPointerEvent, grab: TaskGrab) => void;

export interface Held<T> {
  grab: TaskGrab;
  /** `undefined` while the mouse is not over a day. */
  days: PeriodDays | undefined;
  /** What the view showed when the drag began. Nothing but the dragged period changes until it ends. */
  snapshot: T;
}

/** Less than this is a click. */
const HOLD_DISTANCE = 5;

/** The day below the mouse. Each `[data-week]` is as wide as its seven days. */
export function dayAt(
  root: HTMLElement,
  { clientX: x, clientY: y }: { clientX: number; clientY: number },
  /** Weeks below each other as in the Calendar. Beside each other the nearest day counts, wherever the mouse is. */
  rows: boolean,
): string | undefined {
  const weeks = [...root.querySelectorAll<HTMLElement>('[data-week]')].map((element) => ({
    monday: element.dataset.week ?? '',
    box: element.getBoundingClientRect(),
  }));
  const week = rows
    ? weeks.find(({ box }) => x >= box.left && x < box.right && y >= box.top && y < box.bottom)
    : (weeks.findLast(({ box }) => x >= box.left) ?? weeks[0]);
  if (!week) return undefined;
  const index = Math.floor(((x - week.box.left) / week.box.width) * 7);
  return addDays(week.monday, Math.min(6, Math.max(0, index)));
}

/** Planning with the mouse (Spec M10, stories 8 and 9): bars, their ends, free days and tasks without days. */
export function usePeriodDrag<T>({
  rows,
  onDrop,
}: {
  rows: boolean;
  onDrop: (grab: TaskGrab, days: PeriodDays) => void;
}) {
  const [held, setHeld] = useState<Held<T>>();
  const pointer = useRef({ x: 0, y: 0 });
  const listeners = useRef<AbortController>(undefined);
  useEffect(() => () => listeners.current?.abort(), []);

  function start(
    event: ReactPointerEvent,
    root: HTMLElement | null,
    grab: TaskGrab,
    snapshot: T,
  ): void {
    if (!root || event.pointerType !== 'mouse' || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // The edge of a bar lies on the bar.
    event.stopPropagation();
    listeners.current?.abort();
    const controller = new AbortController();
    listeners.current = controller;
    const { signal } = controller;
    const { pointerId, clientX, clientY } = event;
    const from = dayAt(root, event, rows);
    let last: PointerEvent | undefined;
    let days: PeriodDays | undefined;
    let cancelled = false;
    let frame = 0;
    signal.addEventListener('abort', () => cancelAnimationFrame(frame));

    function cancel(): void {
      controller.abort();
      setHeld(undefined);
    }
    function preview(): void {
      cancelAnimationFrame(frame);
      if (!last || cancelled || !root) return;
      pointer.current = { x: last.clientX, y: last.clientY };
      // Not yet on the days: a title taken to them from its column.
      const outside =
        grab.kind === 'place' &&
        last.clientX < (root.querySelector('[data-week]')?.getBoundingClientRect().left ?? 0);
      const day = outside ? undefined : dayAt(root, last, rows);
      days = day ? draggedDays(grab, from, day) : undefined;
      setHeld((now) =>
        now && now.days?.starts_on === days?.starts_on && now.days?.ends_on === days?.ends_on
          ? now
          : { grab, days, snapshot },
      );
      if (rows && scrollAtEdge(root, last.clientY)) frame = requestAnimationFrame(preview);
    }

    window.addEventListener(
      'pointermove',
      (move) => {
        if (move.pointerId !== pointerId || cancelled) return;
        const distance = Math.hypot(move.clientX - clientX, move.clientY - clientY);
        if (!last && distance < HOLD_DISTANCE) return;
        last = move;
        preview();
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      (up) => {
        if (up.pointerId !== pointerId) return;
        if (!last) return cancel();
        // The mouse is released over a link or a free day, but this was no click.
        const prevent = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener('click', prevent, { once: true, capture: true });
        setTimeout(() => window.removeEventListener('click', prevent, true), 0);
        cancel();
        if (!cancelled && days) onDrop(grab, days);
      },
      { signal },
    );
    window.addEventListener('pointercancel', cancel, { signal });
    window.addEventListener('blur', cancel, { signal });
    window.addEventListener('scroll', preview, { signal, capture: true });
    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key !== 'Escape' || !last) return;
        // Neither the open task nor anything else closes. Releasing the mouse is still no click.
        key.preventDefault();
        cancelled = true;
        cancelAnimationFrame(frame);
        setHeld(undefined);
      },
      { signal },
    );
  }

  return { held, start, pointer };
}

/** Scrolls while the mouse is near the upper or lower edge, so every week can be reached. Whether it moved. */
function scrollAtEdge(root: HTMLElement, y: number): boolean {
  const { top, bottom } = root.getBoundingClientRect();
  const edge = parseFloat(getComputedStyle(root).getPropertyValue('--size-control'));
  const before = root.scrollTop;
  root.scrollTop += (Math.max(0, y - bottom + edge) - Math.max(0, top + edge - y)) / 2;
  return root.scrollTop !== before;
}
