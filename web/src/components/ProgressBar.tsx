import { t } from '@/i18n/en';
import type { ChecklistProgress } from '@/lib/checklist';

/**
 * Fortschritt als Balken (DESIGN.md 8.2), ein Baustein für Zeilen, Checklist, Cards und Projects:
 *
 * - bis 8 Punkte ein Element je Punkt, die erledigten zuerst und mit `data-done`,
 * - ab 9 ein durchgehender Balken: nur der erledigte Teil ist ein Element mit `data-done`, seine Breite steht als
 *   Prozentwert in `style.width`; bei 0 fehlt er,
 * - ohne Punkte nichts.
 *
 * Vorleseprogramme bekommen „2 of 4“. Steht die Zahl sichtbar daneben (`numberShown`), ist der Balken für sie
 * unsichtbar, sonst hörten sie alles doppelt.
 */
export function ProgressBar(props: {
  /** Auch die Zahlen eines Project (Project progress) passen hinein. */
  progress: ChecklistProgress;
  numberShown?: boolean;
}): React.JSX.Element | null {
  const {
    progress: { done, total },
    numberShown,
  } = props;
  if (!total) return null;
  const continuous = total > 8;
  return (
    <span
      className="progress-bar"
      data-continuous={continuous || undefined}
      {...(numberShown
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': t.checklist.progress(done, total) })}
    >
      {continuous
        ? done > 0 && <span data-done style={{ width: `${(100 * done) / total}%` }} />
        : Array.from({ length: total }, (_, index) => (
            <span key={index} data-done={index < done || undefined} />
          ))}
    </span>
  );
}
