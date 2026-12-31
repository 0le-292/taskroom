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

// Vorgabe M9 (Issue #120): die Tests in teps.test.ts legen das Verhalten fest, M9.2 (#121) setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M9.2)', { cause: args });
}

/**
 * Ist der TEP heute fällig, hat er also ein Kästchen zum Abhaken? In der Pause nie. Wer heute schon abgehakt hat, behält
 * das Kästchen bis Mitternacht, auch wenn der geänderte Rhythm heute nicht mehr nennt: Nur so lässt sich der Haken
 * noch wegnehmen.
 */
export function isDueToday(tep: Tep, today: string): boolean {
  return notImplemented(tep, today);
}

/** Wie viele TEPs heute noch offen sind: die Zahl in der Sidebar. */
export function openTepCount(teps: readonly Tep[], today: string): number {
  return notImplemented(teps, today);
}

/** Abhaken verschiebt nichts: Ein geschaffter TEP bleibt an seinem Platz unter den heute fälligen. */
export function tepGroupsOf(teps: readonly Tep[], today: string): TepGroups {
  return notImplemented(teps, today);
}

/**
 * Der zugeklappte Verlauf: die letzten sieben fälligen Tage bis heute, ältester zuerst, egal wie weit sie zurückliegen.
 * Ein Tag zählt als fällig, wenn der damals geltende Rhythm ihn nennt und keine Pause war, oder wenn er geschafft wurde.
 * Weniger als sieben werden nicht aufgefüllt.
 */
export function lastDueDays(tep: Tep, today: string): TepDay[] {
  return notImplemented(tep, today);
}

/**
 * Der aufgeklappte Verlauf: diese Woche und die elf davor, jede ab Montag. Eine Reihe je Wochentag, an dem er in dieser
 * Zeit fällig war, Montag zuerst; andere Wochentage fehlen ganz.
 */
export function tepWeeks(tep: Tep, today: string): TepWeekdayRow[] {
  return notImplemented(tep, today);
}
