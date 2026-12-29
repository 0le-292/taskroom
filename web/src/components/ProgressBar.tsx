/** Anteil, den ein Balken zeigt: Checklist items oder Tasks eines Project. */
export interface Progress {
  done: number;
  total: number;
}

// Vorgabe M8 (Issue #95): die Tests in ProgressBar.test.tsx legen das Verhalten fest, M8.4 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M8.4)', { cause: args });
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
export function ProgressBar(props: {
  progress: Progress;
  numberShown?: boolean;
}): React.JSX.Element | null {
  return notImplemented(props);
}
