/** Zeitzone fuer alle Datumsangaben, auch bei englischer Oberflaeche (CLAUDE.md). */
export const TIME_ZONE = 'Europe/Berlin';

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/**
 * Der heutige Kalendertag in Berlin, `YYYY-MM-DD` (frühester Tag für Pick date beim Due date).
 * Vorgabe M3 (Issue #27), Test in format.test.ts; M3.2 setzt es um.
 */
export function berlinToday(now: Date): string {
  throw new Error('noch nicht umgesetzt (M3.2)', { cause: now });
}

/** Der nächste Kalendertag in Berlin, auch wenn die Nacht 23 oder 25 Stunden hat. */
export function berlinTomorrow(now: Date): string {
  const date = dateFormat.format(now);
  const midnight = Date.UTC(
    Number(date.slice(6)),
    Number(date.slice(3, 5)) - 1,
    Number(date.slice(0, 2)),
  );
  return new Date(midnight + DAY_MS).toISOString().slice(0, 10);
}

/**
 * Datum im deutschen Format (`13.12.2026`). Nimmt PocketBase-Zeitstempel (`2026-12-13 10:00:00.000Z`)
 * und ISO-Zeichenketten an.
 */
export function formatDate(timestamp: string): string {
  return dateFormat.format(new Date(timestamp.replace(' ', 'T')));
}

/** Liest einen PocketBase-Zeitstempel; leer oder unlesbar ergibt `null`. */
export function parseTimestamp(timestamp: string): Date | null {
  if (timestamp === '') {
    return null;
  }
  const date = new Date(timestamp.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Zeitstempel im Format von PocketBase (`2026-12-13 10:00:00.000Z`). Nur fuer die vorlaeufige
 * Anzeige vor der Antwort des Servers; gespeicherte Zeitstempel setzt immer der Server.
 */
export function toTimestamp(date: Date): string {
  return date.toISOString().replace('T', ' ');
}

/** Ein Tag in Millisekunden. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Tage im Trash bis zum Purge (Spec M1, User Story 24; server/hooks.go). */
export const TRASH_RETENTION_DAYS = 30;

/** Datum, ab dem eine geloeschte Task endgueltig entfernt wird (`12.01.2027`). */
export function purgeDate(deletedAt: string): string {
  const deleted = parseTimestamp(deletedAt) ?? new Date(Number.NaN);
  return dateFormat.format(new Date(deleted.getTime() + TRASH_RETENTION_DAYS * DAY_MS));
}
