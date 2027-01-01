import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { flushSync } from 'react-dom';

import type { Column, Card } from '@/lib/boards';
import type { MatrixCard, Quadrant } from '@/lib/matrix';
import type { Task } from '@/lib/tasks';

import { move } from './cardCommands';

export type ToolCard = Card | MatrixCard;
export type CardTarget = Column | { id: Quadrant; sets: ''; name: string };
export interface CardGroup {
  column: CardTarget;
  cards: { card: ToolCard; task: Task }[];
}

interface Drop {
  column: string;
  before: string;
  height: number;
}

function fixedPosition({ column }: CardGroup, source: string) {
  return column.sets === 'done' || (column.sets === 'waiting' && column.id !== source);
}

function destination(
  group: CardGroup,
  source: string,
  card: ToolCard,
  element: HTMLElement,
  y: number,
): string {
  if (group.column.sets === 'done') return group.cards[0]?.card.id ?? '';
  if (fixedPosition(group, source)) {
    return group.cards.find((item) => item.card.position > card.position)?.card.id ?? '';
  }
  for (const row of element.querySelectorAll<HTMLElement>('[data-card]')) {
    const box = row.getBoundingClientRect();
    if (row.dataset.card !== card.id && y < box.top + box.height / 2) return row.dataset.card ?? '';
  }
  return '';
}

export function useCardDrag(columns: CardGroup[], onHold?: (held: boolean) => void) {
  const [drop, setDrop] = useState<Drop>();
  const latest = useRef(columns);
  const refreshPreview = useRef<() => void>(undefined);
  const listeners = useRef<AbortController>(undefined);
  const landing = useRef<() => void>(undefined);
  useLayoutEffect(() => {
    latest.current = columns;
    // The mouse may be stationary while another device moves or removes a card.
    refreshPreview.current?.();
  }, [columns]);
  useEffect(() => () => listeners.current?.abort(), []);

  function start(event: ReactPointerEvent, card: ToolCard, source: string) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.ctrlKey || event.metaKey)
      return;
    const row = event.currentTarget.closest('li');
    const board = row?.closest('.board-columns');
    if (!row || !board) return;
    const box = row.getBoundingClientRect();
    const x = event.clientX,
      y = event.clientY;
    listeners.current?.abort();
    landing.current?.();
    const controller = new AbortController();
    listeners.current = controller;
    const { signal } = controller;
    let held = false;
    let target: Drop | undefined;
    let scrollFrame = 0;
    let cancelled = false;
    const clearPreview = () => {
      refreshPreview.current = undefined;
      cancelAnimationFrame(scrollFrame);
      if (held) onHold?.(false);
      row.removeAttribute('data-held');
      row.style.removeProperty('width');
      row.style.removeProperty('left');
      row.style.removeProperty('top');
    };
    signal.addEventListener('abort', clearPreview);
    function cancel() {
      controller.abort();
      setDrop(undefined);
    }
    // Keep only a target ID. Realtime updates continue rendering the actual cards.
    const preview = (pointer: PointerEvent) => {
      cancelAnimationFrame(scrollFrame);
      if (cancelled || pointer.pointerId !== event.pointerId) return;
      if (!row.isConnected) return cancel();
      const dx = pointer.clientX - x,
        dy = pointer.clientY - y;
      if (!held && Math.hypot(dx, dy) < 5) return;
      const bounds = board.getBoundingClientRect();
      const element = [...board.querySelectorAll<HTMLElement>('[data-column]')].find((item) => {
        const rect = item.getBoundingClientRect();
        return (
          pointer.clientX >= Math.max(bounds.left, rect.left) &&
          pointer.clientX <= Math.min(bounds.right, rect.right) &&
          pointer.clientY >= bounds.top &&
          pointer.clientY <= bounds.bottom &&
          (!('matrix' in card) || (pointer.clientY >= rect.top && pointer.clientY <= rect.bottom))
        );
      });
      const group = latest.current.find((item) => item.column.id === element?.dataset.column);
      const moving = latest.current
        .find((item) => item.column.id === source)
        ?.cards.find((item) => item.card.id === card.id);
      if (!moving) return cancel();
      const next =
        group && element && !(group.column.id === source && group.column.sets === 'done')
          ? {
              column: group.column.id,
              before: destination(group, source, moving.card, element, pointer.clientY),
              height: box.height,
            }
          : undefined;
      // Measure the first destination before lifting the row out of the layout.
      if (!held) {
        held = true;
        onHold?.(true);
        row.dataset.held = '';
        row.style.width = box.width + 'px';
      }
      row.style.left = box.left + dx + 'px';
      row.style.top = box.top + dy + 'px';
      refreshPreview.current = () => preview(pointer);
      if (next?.column !== target?.column || next?.before !== target?.before) {
        target = next;
        setDrop(target);
      }

      // Scroll at the edge so a column or card outside the viewport is reachable.
      const list = element?.querySelector('.board-cards');
      const listBox = list?.getBoundingClientRect();
      const left = board.scrollLeft;
      const top = list?.scrollTop;
      const edge = parseFloat(getComputedStyle(board).getPropertyValue('--size-control'));
      function speed(position: number, min: number, max: number) {
        if (position < min || position > max || max - min < 2 * edge) return 0;
        return (Math.max(0, position - max + edge) - Math.max(0, min + edge - position)) / 2;
      }
      if (pointer.clientY >= bounds.top && pointer.clientY <= bounds.bottom)
        board.scrollLeft += speed(pointer.clientX, bounds.left, bounds.right);
      if (list && listBox) list.scrollTop += speed(pointer.clientY, listBox.top, listBox.bottom);
      if (left !== board.scrollLeft || top !== list?.scrollTop)
        scrollFrame = requestAnimationFrame(() => preview(pointer));
    };
    window.addEventListener('pointermove', preview, { signal });
    window.addEventListener(
      'pointerup',
      (pointer) => {
        if (pointer.pointerId !== event.pointerId) return;
        if (!held) return cancel();
        const prevent = (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
        };
        window.addEventListener('click', prevent, { once: true, capture: true });
        setTimeout(() => window.removeEventListener('click', prevent, true), 0);
        const group = latest.current.find((item) => item.column.id === target?.column);
        if (cancelled || !target || !group || !row.isConnected) return cancel();
        const { column, cards } = group;
        if (source === column.id) {
          const index = cards.findIndex((item) => item.card.id === card.id);
          if (index < 0 || (cards[index + 1]?.card.id ?? '') === target.before) return cancel();
        }
        // The card waits in its new place for the answer instead of jumping back for a moment.
        signal.removeEventListener('abort', clearPreview);
        controller.abort();
        cancelAnimationFrame(scrollFrame);
        refreshPreview.current = undefined;
        // On a quick release React may not have shown the place yet.
        const place = { ...target };
        flushSync(() => setDrop(place));
        const slot = board.querySelector('.board-drop')?.getBoundingClientRect();
        if (slot) {
          row.style.left = slot.left + 'px';
          row.style.top = slot.top + 'px';
        }
        const land = () => {
          if (landing.current !== land) return;
          landing.current = undefined;
          clearPreview();
          setDrop(undefined);
        };
        landing.current = land;
        // After the pending update of the board, so the old place never shows in between.
        void move(
          card,
          column,
          fixedPosition(group, source) ? undefined : target.before,
          () => void setTimeout(land),
        );
      },
      { signal },
    );
    window.addEventListener('pointercancel', cancel, { signal });
    window.addEventListener('blur', cancel, { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return;
        // Keep the pointerup listener to suppress the click on the original link.
        cancelled = true;
        clearPreview();
        setDrop(undefined);
      },
      { signal },
    );
  }
  return { start, drop };
}
