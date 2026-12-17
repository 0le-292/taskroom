import type { PickedDate } from './taskActions';
import type { Task } from './tasks';

/**
 * Due date in der App (Spec M3, User Stories 14 und 15). Speicherung und Rückkehr entscheidet der
 * Server (server/m3_due_date_test.go); die Anzeige rechnet die App mit dem Berliner Kalendertag.
 */

/** Wahl beim Due date: Today, Tomorrow, Pick date (ab heute) oder Remove (`""`). */
export type DueChoice = 'today' | 'tomorrow' | PickedDate | '';

/**
 * Anzeige in der Aufgabenzeile: `upcoming` („due 18.12.“), `today` („due today“) oder `overdue`
 * (ab dem Tag nach dem Due date). `date` ist Tag und Monat deutsch, `18.12.`.
 */
export interface DueLabel {
  kind: 'upcoming' | 'today' | 'overdue';
  date: string;
}

// Vorgabe M3 (Issue #27): die Tests in dueDate.test.ts legen das Verhalten fest, M3.2 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M3.2)', { cause: args });
}

/** Der heutige Kalendertag in Berlin, `YYYY-MM-DD` (frühester Tag für Pick date). */
export function berlinToday(now: Date): string {
  return notImplemented(now);
}

/**
 * Was die Zeile zum Due date zeigt: nur an offenen Tasks mit Due date (auch waiting und snoozed),
 * sonst `null`. Erledigte Tasks zeigen kein Due date.
 */
export function dueLabel(task: Task, now: Date): DueLabel | null {
  return notImplemented(task, now);
}
