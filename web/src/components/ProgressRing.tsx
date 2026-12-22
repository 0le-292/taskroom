import type { ChecklistProgress } from '@/lib/checklist';

/** Mehr Abschnitte sind in dieser Größe nicht mehr zu unterscheiden (DESIGN.md 8.2). */
const MAX_SEGMENTS = 8;

const CENTER = 12;
const RADIUS = 8;
const LENGTH = 2 * Math.PI * RADIUS;
const GAP = 3.2;

/**
 * Fortschritt einer Checklist als Ring: je Punkt ein Abschnitt, bei vielen Punkten ein durchgehender
 * Bogen. Die Zahl dazu steht immer daneben, deshalb ist der Ring für Vorleseprogramme unsichtbar.
 */
export function ProgressRing({
  progress: { done, total },
}: {
  progress: ChecklistProgress;
}): React.JSX.Element {
  const segmented = total <= MAX_SEGMENTS;
  return (
    <svg className="progress-ring" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {segmented ? (
        Array.from({ length: total }, (_, index) => (
          <Arc
            key={index}
            start={index / total}
            share={1 / total}
            gap={total > 1 ? GAP : 0}
            done={index < done}
          />
        ))
      ) : (
        <>
          <Arc start={0} share={1} gap={0} done={false} />
          {done > 0 ? <Arc start={0} share={done / total} gap={0} done /> : null}
        </>
      )}
    </svg>
  );
}

/** Ein Bogen ab `start` über `share` des Rings, beginnend oben, im Uhrzeigersinn. */
function Arc({
  start,
  share,
  gap,
  done,
}: {
  start: number;
  share: number;
  gap: number;
  done: boolean;
}): React.JSX.Element {
  const degrees = 360 * (start + gap / 2 / LENGTH) - 90;
  return (
    <circle
      cx={CENTER}
      cy={CENTER}
      r={RADIUS}
      data-done={done || undefined}
      strokeDasharray={`${LENGTH * share - gap} ${LENGTH}`}
      transform={`rotate(${degrees} ${CENTER} ${CENTER})`}
    />
  );
}
