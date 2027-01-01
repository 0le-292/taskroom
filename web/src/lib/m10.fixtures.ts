import type { Task } from './tasks';

/** Bausteine für die Tests zu M10 (Issue #141): matrix.test.ts, projectTools.test.ts und timeline.test.ts. */

/** Ein Zeitpunkt im Januar 2027, für `created`. */
export const at = (day: number) => `2027-01-${String(day).padStart(2, '0')} 10:00:00.000Z`;

/** Eine offene Task im Project p1, angelegt an diesem Tag im Januar. */
export function task(id: string, day = 1, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    area: 'side_projects',
    project: 'p1',
    inbox_at: at(day),
    snooze_date: '',
    today_mark: '',
    note: '',
    due_date: '',
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
    completed_at: '',
    deleted_at: '',
    created: at(day),
    updated: at(day),
    ...fields,
  };
}

export const waiting: Partial<Task> = { availability: 'waiting' };
export const snoozed: Partial<Task> = { availability: 'snoozed', snooze_date: '2027-02-01' };
export const done: Partial<Task> = { status: 'done', completed_at: at(3) };
export const trashed: Partial<Task> = { deleted_at: at(3) };

/** Ein Werkzeug im Project p1, angelegt an diesem Tag im Januar. Heißt wie seine ID. */
export function tool(id: string, day = 1, project = 'p1') {
  return { id, owner: 'u1', project, name: id, created: at(day), updated: at(day) };
}
