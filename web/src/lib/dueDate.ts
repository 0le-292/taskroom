import { berlinToday, formatShortDate } from './format';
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
 * (ab dem Tag nach dem Due date). `date` enthält das Jahr, wenn es nicht das aktuelle ist.
 */
export interface DueLabel {
  kind: 'upcoming' | 'today' | 'overdue';
  date: string;
}

/**
 * Was die Zeile zum Due date zeigt (Berliner Kalendertag, `berlinToday` in format.ts): nur an offenen Tasks mit Due date (auch waiting und snoozed),
 * sonst `null`. Erledigte Tasks zeigen kein Due date.
 */
export function dueLabel(task: Task, now: Date): DueLabel | null {
  const due = task.due_date;
  if (task.status !== 'open' || !due) return null;
  const today = berlinToday(now);
  return {
    kind: due < today ? 'overdue' : due === today ? 'today' : 'upcoming',
    date: formatShortDate(due, today),
  };
}
