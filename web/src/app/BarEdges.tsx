import type { Task } from '@/lib/tasks';
import type { BarSpan, PeriodDays } from '@/lib/timeline';

import type { StartPeriodDrag } from './usePeriodDrag';

/** The ends of a bar, to drag its first and last day. An end outside the shown days has none. */
export function BarEdges({
  span: { cutStart, cutEnd },
  grab,
  onGrab,
}: {
  span: BarSpan;
  grab: { task: Task; days: PeriodDays };
  onGrab: StartPeriodDrag;
}): React.JSX.Element {
  const edge = (kind: 'start' | 'end') => (
    <span
      className="timeline-edge"
      data-edge={kind}
      onPointerDown={(event) => onGrab(event, { kind, ...grab })}
    />
  );
  return (
    <>
      {cutStart ? null : edge('start')}
      {cutEnd ? null : edge('end')}
    </>
  );
}
