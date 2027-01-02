import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';

import { move } from './cardCommands';
import type { CardGroup, ToolCard } from './cardSlots';
import { edgeSize, edgeSpeed, useMouseDrag } from './mouseDrag';

interface Drop {
  slot: string;
  before: string;
  height: number;
}

function fixedPosition({ slot }: CardGroup, source: string) {
  return slot.sets === 'done' || (slot.sets === 'waiting' && slot.id !== source);
}

function destination(
  group: CardGroup,
  source: string,
  card: ToolCard,
  element: HTMLElement,
  y: number,
): string {
  if (group.slot.sets === 'done') return group.cards[0]?.card.id ?? '';
  if (fixedPosition(group, source)) {
    return group.cards.find((item) => item.card.position > card.position)?.card.id ?? '';
  }
  for (const row of element.querySelectorAll<HTMLElement>('[data-card]')) {
    const box = row.getBoundingClientRect();
    if (row.dataset.card !== card.id && y < box.top + box.height / 2) return row.dataset.card ?? '';
  }
  return '';
}

export function useCardDrag(
  groups: readonly CardGroup[],
  {
    stacked = false,
    onHold,
  }: {
    /** Slots also lie below each other. Otherwise the whole height below a slot belongs to it. */
    stacked?: boolean;
    onHold?: (held: boolean) => void;
  } = {},
) {
  const [drop, setDrop] = useState<Drop>();
  const latest = useRef(groups);
  const refreshPreview = useRef<() => void>(undefined);
  const landing = useRef<() => void>(undefined);
  const startDrag = useMouseDrag();
  useLayoutEffect(() => {
    latest.current = groups;
    // The mouse may be stationary while another device moves or removes a card.
    refreshPreview.current?.();
  }, [groups]);

  function start(event: ReactPointerEvent, card: ToolCard, source: string) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.ctrlKey || event.metaKey)
      return;
    const row = event.currentTarget.closest('li');
    const board = row?.closest('.board-columns');
    if (!row || !board) return;
    const box = row.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    landing.current?.();
    let lifted = false;
    let target: Drop | undefined;
    let scrollFrame = 0;
    const stopPreview = () => {
      refreshPreview.current = undefined;
      cancelAnimationFrame(scrollFrame);
    };
    const clear = () => {
      stopPreview();
      if (lifted) onHold?.(false);
      lifted = false;
      row.removeAttribute('data-held');
      row.style.removeProperty('width');
      row.style.removeProperty('left');
      row.style.removeProperty('top');
      setDrop(undefined);
    };
    // Keep only a target ID. Realtime updates continue rendering the actual cards.
    const preview = (pointer: PointerEvent) => {
      cancelAnimationFrame(scrollFrame);
      if (!row.isConnected) return drag.abort();
      const dx = pointer.clientX - x,
        dy = pointer.clientY - y;
      const bounds = board.getBoundingClientRect();
      const element = [...board.querySelectorAll<HTMLElement>('[data-slot]')].find((item) => {
        const rect = item.getBoundingClientRect();
        return (
          pointer.clientX >= Math.max(bounds.left, rect.left) &&
          pointer.clientX <= Math.min(bounds.right, rect.right) &&
          pointer.clientY >= bounds.top &&
          pointer.clientY <= bounds.bottom &&
          (!stacked || (pointer.clientY >= rect.top && pointer.clientY <= rect.bottom))
        );
      });
      const group = latest.current.find((item) => item.slot.id === element?.dataset.slot);
      const moving = latest.current
        .find((item) => item.slot.id === source)
        ?.cards.find((item) => item.card.id === card.id);
      if (!moving) return drag.abort();
      const next =
        group && element && !(group.slot.id === source && group.slot.sets === 'done')
          ? {
              slot: group.slot.id,
              before: destination(group, source, moving.card, element, pointer.clientY),
              height: box.height,
            }
          : undefined;
      // Measure the first destination before lifting the row out of the layout.
      if (!lifted) {
        lifted = true;
        onHold?.(true);
        row.dataset.held = '';
        row.style.width = box.width + 'px';
      }
      row.style.left = box.left + dx + 'px';
      row.style.top = box.top + dy + 'px';
      refreshPreview.current = () => preview(pointer);
      if (next?.slot !== target?.slot || next?.before !== target?.before) {
        target = next;
        setDrop(target);
      }

      // Scroll at the edge so a slot or card outside the viewport is reachable.
      const list = element?.querySelector('.board-cards');
      const listBox = list?.getBoundingClientRect();
      const left = board.scrollLeft;
      const top = list?.scrollTop;
      const edge = edgeSize(board);
      function speed(position: number, min: number, max: number) {
        if (position < min || position > max || max - min < 2 * edge) return 0;
        return edgeSpeed(position, min, max, edge);
      }
      if (pointer.clientY >= bounds.top && pointer.clientY <= bounds.bottom)
        board.scrollLeft += speed(pointer.clientX, bounds.left, bounds.right);
      if (list && listBox) list.scrollTop += speed(pointer.clientY, listBox.top, listBox.bottom);
      if (left !== board.scrollLeft || top !== list?.scrollTop)
        scrollFrame = requestAnimationFrame(() => preview(pointer));
    };
    const release = () => {
      const group = latest.current.find((item) => item.slot.id === target?.slot);
      if (!target || !group || !row.isConnected) return clear();
      const { slot, cards } = group;
      if (source === slot.id) {
        const index = cards.findIndex((item) => item.card.id === card.id);
        if (index < 0 || (cards[index + 1]?.card.id ?? '') === target.before) return clear();
      }
      // The card waits in its new place for the answer instead of jumping back for a moment.
      stopPreview();
      // On a quick release React may not have shown the place yet.
      const place = { ...target };
      flushSync(() => setDrop(place));
      const gap = board.querySelector('.board-drop')?.getBoundingClientRect();
      if (gap) {
        row.style.left = gap.left + 'px';
        row.style.top = gap.top + 'px';
      }
      const land = () => {
        if (landing.current !== land) return;
        landing.current = undefined;
        clear();
      };
      landing.current = land;
      // After the pending update of the board, so the old place never shows in between.
      void move(
        card,
        slot,
        fixedPosition(group, source) ? undefined : target.before,
        () => void setTimeout(land),
      );
    };
    const drag: AbortController = startDrag(event, { follow: preview, drop: release, clear });
  }
  return { start, drop };
}
