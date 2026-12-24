import type { Task } from './tasks';

/**
 * Zeilen einer Liste samt Bewegung (DESIGN.md 5.1). Die Daten ändern sich immer sofort; hier bleibt nur
 * die Zeile einer selbst weggenommenen Task stehen, bis ihre Bewegung zu Ende ist. Jede Task hat höchstens
 * eine Zeile, deshalb kann `Undo` mitten in der Bewegung weder etwas verlieren noch verdoppeln.
 */

/** Eine eigene, gerade laufende Änderung an einer Task (app/ownChanges.ts). */
export type OwnChange = 'complete' | 'other';

export type RowPhase =
  | 'resting'
  /** Neu in der Liste. */
  | 'entering'
  /** War schon am Gehen und kam mit `Undo` zurück. */
  | 'returning'
  /** Abgehakt, bleibt aber in der Liste stehen (Suche). */
  | 'ticked'
  /** Abgehakt und auf dem Weg hinaus. */
  | 'completing'
  /** Auf dem Weg hinaus, ohne Haken. */
  | 'leaving';

export interface ListRow {
  task: Task;
  phase: RowPhase;
}

export function isLeaving({ phase }: ListRow): boolean {
  return phase === 'completing' || phase === 'leaving';
}

/** Beim Laden bewegt sich nichts. */
export function restingRows(tasks: readonly Task[]): readonly ListRow[] {
  return tasks.map((task) => ({ task, phase: 'resting' }));
}

function shownPhase(task: Task, before: ListRow | undefined, own: OwnChange | undefined): RowPhase {
  if (before === undefined) return own ? 'entering' : 'resting';
  if (isLeaving(before)) return own ? 'returning' : 'resting';
  if (own === 'complete' && before.task.status === 'open' && task.status === 'done') {
    return 'ticked';
  }
  return before.phase;
}

function leavingRow(before: ListRow, own: OwnChange | undefined): ListRow | undefined {
  if (isLeaving(before)) return before;
  if (own === undefined) return undefined;
  const completing = own === 'complete' && before.task.status === 'open';
  return { task: before.task, phase: completing ? 'completing' : 'leaving' };
}

/** Die Zeilen nach einer Änderung der Liste. Unverändert kommt derselbe Stand zurück. */
export function nextRows(
  rows: readonly ListRow[],
  tasks: readonly Task[],
  ownChange: (id: string) => OwnChange | undefined,
): readonly ListRow[] {
  const before = new Map(rows.map((row) => [row.task.id, row]));
  const next = tasks.map((task): ListRow => {
    const row = before.get(task.id);
    const phase = shownPhase(task, row, ownChange(task.id));
    return row?.task === task && row.phase === phase ? row : { task, phase };
  });

  const listed = new Set(tasks.map(({ id }) => id));
  let previous: string | undefined;
  for (const row of rows) {
    const { id } = row.task;
    if (!listed.has(id)) {
      const leaving = leavingRow(row, ownChange(id));
      if (leaving === undefined) continue;
      // Behind the row it stood below, so that nothing else moves yet.
      next.splice(next.findIndex(({ task }) => task.id === previous) + 1, 0, leaving);
    }
    previous = id;
  }

  const unchanged = next.length === rows.length && next.every((row, index) => row === rows[index]);
  return unchanged ? rows : next;
}

/** Nach dem Ende der Bewegung: Gehende Zeilen verschwinden, die übrigen kommen zur Ruhe. */
export function settleRow(rows: readonly ListRow[], id: string): readonly ListRow[] {
  return rows.flatMap((row) => {
    if (row.task.id !== id) return [row];
    return isLeaving(row) ? [] : [{ task: row.task, phase: 'resting' as const }];
  });
}
