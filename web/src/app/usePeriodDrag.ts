import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { addDays } from '@/lib/days';
import type { Task } from '@/lib/tasks';
import { draggedDays, sameDays, type PeriodDays, type PeriodGrab } from '@/lib/timeline';

import { edgeSize, edgeSpeed, useMouseDrag } from './mouseDrag';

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
  const startDrag = useMouseDrag();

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
    const { clientX, clientY } = event;
    const from = dayAt(root, { clientX, clientY }, rows);
    let moved = false;
    let last: PointerEvent | undefined;
    let days: PeriodDays | undefined;
    let frame = 0;

    function preview(): void {
      cancelAnimationFrame(frame);
      if (!last || !root) return;
      pointer.current = { x: last.clientX, y: last.clientY };
      // Not yet on the days: a title taken to them from its column.
      const outside =
        grab.kind === 'place' &&
        last.clientX < (root.querySelector('[data-week]')?.getBoundingClientRect().left ?? 0);
      const day = outside ? undefined : dayAt(root, last, rows);
      days = day ? draggedDays(grab, from, day) : undefined;
      setHeld((now) => (now && sameDays(now.days, days) ? now : { grab, days, snapshot }));
      if (rows && scrollAtEdge(root, last.clientY)) frame = requestAnimationFrame(preview);
    }
    function clear(): void {
      cancelAnimationFrame(frame);
      last = undefined;
      setHeld(undefined);
    }

    const { signal } = startDrag(event, {
      follow: (move) => {
        moved = true;
        last = move;
        preview();
      },
      drop: () => {
        clear();
        if (days) onDrop(grab, days);
      },
      clear,
      escape: (key) => {
        if (!moved) return false;
        // Neither the open task nor anything else closes.
        key.preventDefault();
        return true;
      },
    });
    window.addEventListener('scroll', preview, { signal, capture: true });
  }

  return { held, start, pointer };
}

/** Scrolls while the mouse is near the upper or lower edge, so every week can be reached. Whether it moved. */
function scrollAtEdge(root: HTMLElement, y: number): boolean {
  const { top, bottom } = root.getBoundingClientRect();
  const before = root.scrollTop;
  root.scrollTop += edgeSpeed(y, top, bottom, edgeSize(root));
  return root.scrollTop !== before;
}
