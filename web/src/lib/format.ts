import type { PickedDate } from './taskActions';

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
 */
export function berlinToday(now: Date): string {
  return dateFormat.format(now).split('.').reverse().join('-');
}

/** Der nächste Kalendertag in Berlin, auch wenn die Nacht 23 oder 25 Stunden hat. */
export function berlinTomorrow(now: Date): string {
  const midnight = Date.parse(berlinToday(now));
  return new Date(midnight + DAY_MS).toISOString().slice(0, 10);
}

export async function serverTime(signal: AbortSignal): Promise<Date> {
  const response = await fetch('/api/health', { cache: 'no-store', signal });
  const header = response.headers.get('Date');
  const now = header === null ? Number.NaN : Date.parse(header);
  if (!response.ok || Number.isNaN(now)) {
    throw new Error('Server time unavailable');
  }
  return new Date(now);
}

export function parsePickedDate(text: string): PickedDate | undefined {
  const value = text.trim();
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return undefined;
  const iso = `${value.slice(6)}-${value.slice(3, 5)}-${value.slice(0, 2)}` as PickedDate;
  const date = new Date(iso);
  if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso) {
    return iso;
  }
  return undefined;
}

/**
 * Datum im deutschen Format (`13.12.2026`). Nimmt PocketBase-Zeitstempel (`2026-12-13 10:00:00.000Z`)
 * und ISO-Zeichenketten an.
 */
export function formatDate(timestamp: string): string {
  return dateFormat.format(new Date(timestamp.replace(' ', 'T')));
}

/**
 * Ein Tag `YYYY-MM-DD` für Listen, Karten, die Timeline und Meldungen: `15.03.`, mit Jahr nur, wenn es nicht das aktuelle ist:
 * `01.01.2028` (DESIGN.md 7). `today` ist der heutige Tag in Berlin. Details, Auswahl, All done und Trash nehmen `formatDate`.
 */
export function formatShortDate(day: string, today: string): string {
  const year = day.slice(0, 4);
  const dayMonth = `${day.slice(8, 10)}.${day.slice(5, 7)}.`;
  return year === today.slice(0, 4) ? dayMonth : dayMonth + year;
}

/**
 * Zwei Tage in der Timeline: `14.01. – 16.01.`, an einem Tag nur `14.01.`. Das Jahr steht nur am Ende und nur, wenn es nicht das aktuelle
 * ist: `28.12. – 24.01.` im Januar, `28.12. – 24.01.2027` im Dezember davor. Ab einem Jahr Länge steht das Jahr auch am Beginn, sonst
 * wäre es nicht eindeutig. `weekday` nennt den Wochentag, der vor jedem Tag steht, für die Agenda und den Hinweis beim Ziehen:
 * `Thu 14.01. – Sat 16.01.`.
 */
export function formatDayRange(
  startsOn: string,
  endsOn: string,
  today: string,
  weekday?: (day: string) => string,
): string {
  const named = (day: string, text: string) => (weekday ? `${weekday(day)} ${text}` : text);
  const end = named(endsOn, formatShortDate(endsOn, today));
  if (startsOn === endsOn) return end;
  // The start carries its year only if the same day and month come up again before the end.
  const nextYear = String(Number(startsOn.slice(0, 4)) + 1) + startsOn.slice(4);
  const start = formatShortDate(startsOn, endsOn >= nextYear ? today : startsOn);
  return `${named(startsOn, start)} – ${end}`;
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
