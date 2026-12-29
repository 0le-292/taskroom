import type { DueLabel } from '@/lib/dueDate';
import type { Task } from '@/lib/tasks';

/** Fälligkeit, wie sie ab M8 in Listen und auf Cards steht (DESIGN.md 7 und 8.2). */
export interface DueText {
  kind: DueLabel['kind'];
  /** `Wed 30.12.`, `Today` oder `Overdue 28.12.` */
  text: string;
}

// Vorgabe M8 (Issue #95): die Tests in dueText.test.ts legen das Verhalten fest, M8.4 setzt es um.

/**
 * Der Text zum Due date einer Task. Wann es etwas zu zeigen gibt und welcher Tag zählt, entscheidet weiter `dueLabel`.
 * Der Wochentag gehört zum Due date selbst, egal in welcher Zeitzone das Gerät steht.
 */
export function dueText(task: Task, now: Date): DueText | null {
  throw new Error('noch nicht umgesetzt (M8.4)', { cause: [task, now] });
}
