/**
 * Repeat an einer Task (Spec M9, Stories 19 bis 27; GLOSSARY.md, Repeat und Show in inbox; ADR 0007). Die nächste Task
 * legt nur der Server an (server/m9_repeat_*_test.go). Die App rechnet ihr Due date aus, damit der Toast es sofort
 * nennen kann, und prüft die Eingabe unter `Custom`.
 */

/** `''` heißt Never. */
export type Repeat = '' | 'monthly' | 'yearly';

/** Die Einstellungen für die Wiederholung einer Task. */
export interface RepeatFields {
  /** Fälligkeit in Berlin (`YYYY-MM-DD`) oder leer. */
  due_date: string;
  /** Nur mit Due date. */
  repeat: Repeat;
  /** Der ursprüngliche Kalendertag (1 bis 31), ohne Repeat 0. Setzt der Server. */
  repeat_day: number;
  /** Wie viele Tage vor dem Due date die nächste Task in die Inbox kommt, 0 = am Due date. */
  show_in_inbox: number;
}

/** Der längste Vorlauf in Tagen: monatlich 27, jährlich 364. */
export function maxShowInInbox(repeat: Exclude<Repeat, ''>): number {
  return repeat === 'monthly' ? 27 : 364;
}

/**
 * Das Due date der nächsten Task `YYYY-MM-DD`, wenn diese erledigt wird, sonst `null`. Gezählt wird vom Due date aus, nie
 * von heute. In kürzeren Monaten gilt der letzte Tag, danach wieder der gemerkte. Passt der gemerkte Tag nicht zum Due
 * date (nach einem Ausflug auf das Image von M8), zählt das Due date.
 */
export function nextDueDate(task: RepeatFields): string | null {
  if (!task.repeat || !task.due_date) return null;
  const date = new Date(task.due_date);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  const anchor = Math.min(date.getUTCDate(), task.repeat_day) === day ? task.repeat_day : day;
  const months = task.repeat === 'monthly' ? 1 : 12;
  // Day zero of the following month is the last day of the target month.
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(anchor, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

/**
 * Was die App sendet, wenn der Nutzer Repeat wählt. Der Vorlauf bleibt, außer er ist für die neue Wahl zu lang: Dann gilt
 * der längste erlaubte. Der Server lehnte ihn sonst ab.
 */
export function repeatPatch(
  task: RepeatFields,
  repeat: Repeat,
): Pick<RepeatFields, 'repeat' | 'show_in_inbox'> {
  return {
    repeat,
    show_in_inbox: repeat ? Math.min(task.show_in_inbox, maxShowInInbox(repeat)) : 0,
  };
}

/**
 * Liest die Zahl unter `Custom`: ganze Tage von 1 bis zum längsten Vorlauf, Leerzeichen am Rand zählen nicht. Alles
 * andere ist `undefined`, dann steht am Feld, was geht.
 */
export function parseShowInInbox(text: string, repeat: Exclude<Repeat, ''>): number | undefined {
  const value = Number(text);
  return /^[0-9]+$/.test(text.trim()) && value >= 1 && value <= maxShowInInbox(repeat)
    ? value
    : undefined;
}
