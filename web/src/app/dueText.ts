import { dueLabel, type DueLabel } from '@/lib/dueDate';
import type { Task } from '@/lib/tasks';

/** Fälligkeit, wie sie ab M8 in Listen und auf Cards steht (DESIGN.md 7 und 8.2). */
export interface DueText {
  kind: DueLabel['kind'];
  /** `Wed 30.12.`, `Today` oder `Overdue 28.12.` */
  text: string;
}

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
export function dueText(task: Task, now: Date): DueText | null {
  const label = dueLabel(task, now);
  if (!label) return null;
  const { kind, date } = label;
  const text =
    kind === 'today'
      ? 'Today'
      : kind === 'overdue'
        ? `Overdue ${date}`
        : `${weekday.format(new Date(task.due_date))} ${date}`;
  return { kind, text };
}
