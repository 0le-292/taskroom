import { useContext, useLayoutEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import type { PeriodDays } from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { periodWithLength } from './periodText';

/** What releasing the mouse would save, beside the mouse. */
export function PeriodDragTip({
  days,
  pointer,
}: {
  days: PeriodDays;
  pointer: RefObject<{ x: number; y: number }>;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    function place(): void {
      const element = tip.current;
      if (!element) return;
      const { x, y } = pointer.current;
      const space = element.offsetWidth / 2;
      element.style.left = `${Math.max(space, Math.min(window.innerWidth - space, x))}px`;
      element.style.top = `${y}px`;
    }
    place();
    window.addEventListener('pointermove', place);
    return () => window.removeEventListener('pointermove', place);
  }, [days, pointer]);
  return createPortal(
    <div ref={tip} className="timeline-drag-tip" aria-hidden="true">
      {periodWithLength(days, today)}
    </div>,
    document.body,
  );
}
