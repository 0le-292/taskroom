import { toTimestamp } from '@/lib/format';
import {
  assignPatch,
  captureTask,
  isUndoable,
  patchFor,
  snoozePatch,
  undoApplies,
  undoPatchFor,
  undoMoveApplies,
  undoMovePatch,
  waitPatch,
  type AssignTarget,
  type SnoozeChoice,
  type TaskAction,
  type TaskPatch,
  type UndoableAction,
} from '@/lib/taskActions';
import { currentUserId, pbBackend, worksetQueryKey, type Task } from '@/lib/tasks';
import { patchTask, withTask } from '@/lib/workset';

import { queryClient } from './queryClient';
import { showToast } from './toast';

/**
 * Befehle der Oberflaeche. Jede Aenderung erscheint sofort (vorlaeufig im Arbeitsbestand), geht
 * dann direkt an den Server (ADR 0002) und trifft immer genau eine Task.
 *
 * Reihenfolge je Task: Kommt die Antwort einer aelteren Aenderung erst nach einer neueren an (z. B.
 * Complete, dann gleich Undo), wird sie nicht mehr eingesetzt; massgeblich ist die neuere.
 */

const latest = new Map<string, number>();
let sequence = 0;

function read(): Task[] {
  return queryClient.getQueryData<Task[]>(worksetQueryKey) ?? [];
}

function write(update: (tasks: Task[]) => Task[]): void {
  queryClient.setQueryData<Task[]>(worksetQueryKey, (tasks) => update(tasks ?? []));
}

/** Vorlaeufige Anzeige einer Aenderung, bis der Server antwortet. */
function preview(patch: TaskPatch): Partial<Task> {
  const now = toTimestamp(new Date());
  if (patch.status === 'done') {
    return { ...patch, completed_at: now };
  }
  if (patch.status === 'open') {
    return { ...patch, completed_at: '' };
  }
  if (patch.deleted_at !== undefined && patch.deleted_at !== '') {
    return { ...patch, deleted_at: now };
  }
  return patch;
}

/** Sendet eine Aenderung an genau einer Task; meldet, ob sie gespeichert wurde. */
async function change(id: string, patch: TaskPatch, optimistic = true): Promise<boolean> {
  await queryClient.cancelQueries({ queryKey: worksetQueryKey });
  sequence += 1;
  const mine = sequence;
  latest.set(id, mine);

  const before = read().find((task) => task.id === id);
  const shown = optimistic ? preview(patch) : undefined;
  if (shown !== undefined) {
    write((tasks) => patchTask(tasks, id, shown));
  }

  try {
    const saved = await pbBackend.update(id, patch);
    if (latest.get(id) === mine) {
      write((tasks) => withTask(tasks, saved));
    }
    return true;
  } catch {
    // Nicht gespeichert: nur die eigenen Felder zuruecknehmen, und nur, wenn keine neuere
    // Aenderung an dieser Task laeuft.
    if (latest.get(id) === mine && before !== undefined && shown !== undefined) {
      const restored: Partial<Task> = {};
      for (const field of Object.keys(shown) as (keyof Task)[]) {
        Object.assign(restored, { [field]: before[field] });
      }
      write((tasks) => patchTask(tasks, id, restored));
    }
    return false;
  }
}

export function assignTask(id: string, target: AssignTarget): Promise<boolean> {
  return change(id, assignPatch(target), false);
}

export async function moveTask(id: string, choice: 'waiting' | SnoozeChoice): Promise<boolean> {
  const before = read().find((task) => task.id === id);
  if (
    before?.status !== 'open' ||
    before.deleted_at !== '' ||
    before.availability !== 'available'
  ) {
    return false;
  }
  const action = choice === 'waiting' ? 'waiting' : 'snoozed';
  const patch = choice === 'waiting' ? waitPatch() : snoozePatch(choice);
  if (!(await change(id, patch, false))) {
    return false;
  }

  showToast({
    kind: action,
    undo: () => {
      if (
        undoMoveApplies(
          read().find((task) => task.id === id),
          action,
        )
      ) {
        void change(id, undoMovePatch(before), false).then(reportSaveFailure);
      }
    },
  });
  return true;
}

function reportSaveFailure(saved: boolean): void {
  if (!saved) {
    showToast({ kind: 'notSaved' });
  }
}

/** Umbenennen (Spec M1, User Story 12). */
export function renameTask(id: string, title: string): Promise<boolean> {
  return change(id, { title });
}

/** Complete, Reopen, Delete oder Restore an genau einer Task. */
export async function runAction(id: string, action: TaskAction): Promise<void> {
  const ok = await change(id, patchFor(action));
  if (!ok) {
    showToast({ kind: 'notSaved' });
    return;
  }
  if (isUndoable(action)) {
    showToast({
      kind: action === 'complete' ? 'completed' : 'deleted',
      undo: () => void undo(id, action),
    });
  }
}

/** Undo: die gezielte Gegenaktion an dieser einen Task (GLOSSARY.md, Undo). */
async function undo(id: string, action: UndoableAction): Promise<void> {
  if (
    !undoApplies(
      read().find((task) => task.id === id),
      action,
    )
  ) {
    return;
  }
  const ok = await change(id, undoPatchFor(action));
  if (!ok) {
    showToast({ kind: 'notSaved' });
  }
}

/** Erfassen mit der ID aus der App; die neue Task steht danach oben in der Inbox. */
export async function captureNewTask(id: string, title: string): Promise<void> {
  const saved = await captureTask(pbBackend, { id, owner: currentUserId(), title });
  // Ein laufendes Nachladen kann aelter sein als die neue Task und sie beim Eintreffen verdraengen.
  // Es wird abgebrochen und nach dem Einsetzen neu gestartet; das Ergebnis kennt die Task dann.
  const state = queryClient.getQueryState(worksetQueryKey);
  const reload = state?.status !== 'success' || state.fetchStatus === 'fetching';
  await queryClient.cancelQueries({ queryKey: worksetQueryKey });
  if (queryClient.getQueryState(worksetQueryKey)?.status === 'success') {
    write((tasks) => withTask(tasks, saved));
  }
  if (reload) {
    await queryClient.invalidateQueries({ queryKey: worksetQueryKey });
  }
}
