/** Zeitzone fuer alle Datumsangaben, auch bei englischer Oberflaeche (CLAUDE.md). */
export const TIME_ZONE = 'Europe/Berlin';

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/**
 * Datum im deutschen Format (`13.12.2026`). Nimmt PocketBase-Zeitstempel (`2026-12-13 10:00:00.000Z`)
 * und ISO-Zeichenketten an.
 */
export function formatDate(timestamp: string): string {
  return dateFormat.format(new Date(timestamp.replace(' ', 'T')));
}
