import { useRef, type HTMLAttributes } from 'react';

const swipeDistance = 44;

export function useColumnSwipe(move: (direction: -1 | 1) => void): HTMLAttributes<HTMLDivElement> {
  const start = useRef<{ id: number; x: number; y: number }>(null);
  const swiped = useRef(false);

  return {
    onPointerDownCapture(event) {
      if (!event.isPrimary) return;
      swiped.current = false;
      start.current = null;
      if (event.pointerType === 'touch' && event.currentTarget.contains(event.target as Node)) {
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    },
    onPointerCancelCapture(event) {
      if (start.current?.id === event.pointerId) start.current = null;
    },
    onPointerUpCapture(event) {
      const origin = start.current;
      if (origin?.id !== event.pointerId) return;
      start.current = null;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      if (Math.abs(dx) < swipeDistance || Math.abs(dx) <= Math.abs(dy)) return;
      swiped.current = true;
      move(dx < 0 ? 1 : -1);
    },
    onClickCapture(event) {
      // Touch browsers can still synthesize a click on the Card after a swipe.
      if (!swiped.current || event.detail === 0) return;
      swiped.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
