/**
 * TEPs (Spec M9, Stories 1 bis 10; GLOSSARY.md, TEP, Rhythm, History und Pause; ADR 0006). Der Server speichert nur, was
 * geschafft ist und ab welchem Tag welcher Rhythm oder eine Pause galt (server/m9_teps_test.go). Was fällig war und was
 * nicht geschafft wurde, wird hier abgeleitet.
 *
 * `today` ist überall der heutige Tag `YYYY-MM-DD` in Berlin (`BerlinDayContext`). Wechselt er bei offenem Fenster,
 * stimmt mit denselben Daten alles für den neuen Tag.
 */

/** Name der Collection, wie in `server/migrations`. */
export const tepsCollection = 'teps';

/** Die Wochentage, wie der Server sie nennt, ab Montag. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Was ab einem Tag galt. */
export interface TepRhythm {
  /** Erster Tag `YYYY-MM-DD`. Gilt bis zum Tag vor dem nächsten Eintrag. */
  from: string;
  /** Mindestens einer, in der Reihenfolge von `WEEKDAYS`. Alle sieben sind Every day. */
  days: Weekday[];
  paused: boolean;
}

/** Ein TEP, wie der Server ihn liefert. */
export interface Tep {
  /** Vergibt die App (ADR 0002). */
  id: string;
  owner: string;
  /** 1 bis 500 Zeichen, getrimmt. */
  title: string;
  /** Der Rhythm, der jetzt gilt. */
  days: Weekday[];
  paused: boolean;
  /** Ab wann was galt, ältester Eintrag zuerst. Der erste beginnt am Tag des Anlegens. Setzt der Server. */
  rhythms: TepRhythm[];
  /** Die geschafften Tage `YYYY-MM-DD`, aufsteigend. Setzt der Server. */
  done: string[];
  created: string;
  updated: string;
}

/** Ein Kästchen im Verlauf: grün, wenn `done`, sonst grau, und mit Ring, wenn `today`. */
export interface TepDay {
  day: string;
  done: boolean;
  today: boolean;
}

/** Eine Reihe des aufgeklappten Verlaufs. */
export interface TepWeekdayRow {
  weekday: Weekday;
  /** Zwölf Wochen, diese zuletzt. `null`: An dem Tag war er nicht fällig, die Stelle bleibt leer. */
  weeks: (TepDay | null)[];
}

/** Die Ansicht TEPs von oben nach unten, je Gruppe in der Reihenfolge des Anlegens. */
export interface TepGroups {
  due: Tep[];
  /** Läuft, ist aber heute nicht fällig (`not today`). */
  notToday: Tep[];
  paused: Tep[];
}

// Treat Berlin calendar dates as UTC midnights for arithmetic across DST changes.
function weekdayIndex(day: string) {
  return (new Date(day).getUTCDay() + 6) % 7;
}
function shift(day: string, offset: number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function isEveryDay(days: readonly Weekday[]) {
  return days.length === WEEKDAYS.length;
}

export function isDueToday(tep: Tep, today: string) {
  return (
    !tep.paused && (tep.done.includes(today) || tep.days.includes(WEEKDAYS[weekdayIndex(today)]!))
  );
}

export function openTepCount(teps: readonly Tep[], today: string) {
  return teps.filter((tep) => isDueToday(tep, today) && !tep.done.includes(today)).length;
}

export function tepGroupsOf(teps: readonly Tep[], today: string): TepGroups {
  const groups: TepGroups = { due: [], notToday: [], paused: [] };
  for (const tep of [...teps].sort(
    (a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id),
  )) {
    groups[tep.paused ? 'paused' : isDueToday(tep, today) ? 'due' : 'notToday'].push(tep);
  }
  return groups;
}

// Walk backwards through the applicable rhythms. A check survives changes on that day.
function* history(tep: Tep, today: string, start?: string): Generator<TepDay> {
  const done = new Set(tep.done);
  let day = today;
  for (const rhythm of [...tep.rhythms].reverse()) {
    while (day >= rhythm.from) {
      if (start && day < start) return;
      const checked = done.has(day);
      if (checked || (!rhythm.paused && rhythm.days.includes(WEEKDAYS[weekdayIndex(day)]!))) {
        yield { day, done: checked, today: day === today };
      }
      day = shift(day, -1);
    }
  }
}

export function lastDueDays(tep: Tep, today: string): TepDay[] {
  const days: TepDay[] = [];
  for (const day of history(tep, today)) {
    days.unshift(day);
    if (days.length === 7) break;
  }
  return days;
}

export function tepWeeks(tep: Tep, today: string): TepWeekdayRow[] {
  const start = shift(today, -77 - weekdayIndex(today));
  const due = new Map(Array.from(history(tep, today, start), (day) => [day.day, day]));
  return WEEKDAYS.map((weekday, index) => ({
    weekday,
    weeks: Array.from({ length: 12 }, (_, week) => due.get(shift(start, 7 * week + index)) ?? null),
  })).filter((row) => row.weeks.some(Boolean));
}
