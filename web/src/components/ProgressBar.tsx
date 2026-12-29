/** Anteil, den ein Balken zeigt: Checklist items oder Tasks eines Project. */
export interface Progress {
  done: number;
  total: number;
}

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
export function ProgressBar({
  progress: { done, total },
  numberShown = false,
}: {
  progress: Progress;
  numberShown?: boolean;
}): React.JSX.Element | null {
  if (total === 0) return null;
  const label = `${done.toLocaleString('de-DE')} of ${total.toLocaleString('de-DE')}`;
  const spoken = numberShown ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label };
  return (
    <span className="progress-bar" {...spoken}>
      {total <= 8 ? (
        Array.from({ length: total }, (_, i) => <span key={i} data-done={i < done || undefined} />)
      ) : done > 0 ? (
        <span data-done style={{ width: `${(100 * done) / total}%` }} />
      ) : null}
    </span>
  );
}
