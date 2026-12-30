import { t } from '@/i18n/en';
import { dueLabel, type DueLabel } from '@/lib/dueDate';
import type { Task } from '@/lib/tasks';

/** Fälligkeit, wie sie ab M8 in Listen und auf Cards steht (DESIGN.md 7 und 8.2). */
export interface DueText {
  kind: DueLabel['kind'];
  /** `Wed 30.12.`, `Today` oder `Overdue 28.12.` */
  text: string;
}

/**
 * Der Text zum Due date einer Task. Wann es etwas zu zeigen gibt und welcher Tag zählt, entscheidet weiter `dueLabel`.
 * Der Wochentag gehört zum Due date selbst, egal in welcher Zeitzone das Gerät steht.
 */
export function dueText(task: Task, now: Date): DueText | null {
  const due = dueLabel(task, now);
  if (!due) return null;
  const { kind, date } = due;
  switch (kind) {
    case 'today':
      return { kind, text: t.dueDate.today };
    case 'overdue':
      return { kind, text: t.dueDate.overdue(date) };
    case 'upcoming':
      return { kind, text: t.dueDate.upcoming(new Date(task.due_date), date) };
  }
}
