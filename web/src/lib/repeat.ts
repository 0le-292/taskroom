/**
 * Repeat an einer Task (Spec M9, Stories 19 bis 27; GLOSSARY.md, Repeat und Show in inbox; ADR 0007). Die nächste Task
 * legt nur der Server an (server/m9_repeat_*_test.go). Die App rechnet ihr Due date aus, damit der Toast es sofort
 * nennen kann, und prüft die Eingabe unter `Custom`.
 */

/** `''` heißt Never. */
export type Repeat = '' | 'monthly' | 'yearly';

/** Die Felder einer Task, um die es geht. #126 nimmt sie in `Task` auf, dazu `next_task: string`. */
export interface RepeatFields {
  due_date: string;
  /** Nur mit Due date. */
  repeat: Repeat;
  /** Der ursprüngliche Kalendertag (1 bis 31), ohne Repeat 0. Setzt der Server. */
  repeat_day: number;
  /** Wie viele Tage vor dem Due date die nächste Task in die Inbox kommt, 0 = am Due date. */
  show_in_inbox: number;
}

// Vorgabe M9 (Issue #120): die Tests in repeat.test.ts legen das Verhalten fest, M9.4 (#126) setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M9.4)', { cause: args });
}

/** Der längste Vorlauf in Tagen: monatlich 27, jährlich 364. */
export function maxShowInInbox(repeat: Exclude<Repeat, ''>): number {
  return notImplemented(repeat);
}

/**
 * Das Due date der nächsten Task `YYYY-MM-DD`, wenn diese erledigt wird, sonst `null`. Gezählt wird vom Due date aus, nie
 * von heute. In kürzeren Monaten gilt der letzte Tag, danach wieder der gemerkte. Passt der gemerkte Tag nicht zum Due
 * date (nach einem Ausflug auf das Image von M8), zählt das Due date.
 */
export function nextDueDate(task: RepeatFields): string | null {
  return notImplemented(task);
}

/**
 * Was die App sendet, wenn der Nutzer Repeat wählt. Der Vorlauf bleibt, außer er ist für die neue Wahl zu lang: Dann gilt
 * der längste erlaubte. Der Server lehnte ihn sonst ab.
 */
export function repeatPatch(
  task: RepeatFields,
  repeat: Repeat,
): Pick<RepeatFields, 'repeat' | 'show_in_inbox'> {
  return notImplemented(task, repeat);
}

/**
 * Liest die Zahl unter `Custom`: ganze Tage von 1 bis zum längsten Vorlauf, Leerzeichen am Rand zählen nicht. Alles
 * andere ist `undefined`, dann steht am Feld, was geht.
 */
export function parseShowInInbox(text: string, repeat: Exclude<Repeat, ''>): number | undefined {
  return notImplemented(text, repeat);
}
