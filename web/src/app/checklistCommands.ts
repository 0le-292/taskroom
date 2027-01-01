import {
  checklistOf,
  positionForReorder,
  positionForUndo,
  type ChecklistItem,
} from '@/lib/checklist';
import {
  addChecklistItem,
  checklistQuery,
  checklistQueryKey,
  deleteChecklistItem,
  openChecklistsQuery,
  saveChecklistItem,
  undoDeleteChecklistItem,
  type ChecklistPatch,
} from '@/lib/checklistItems';

import type { AddTarget } from './addDraft';
import { queryClient } from './queryClient';
import { requestOrder } from './requestOrder';
import { showToast } from './toast';
import { loadCurrent, undoableRemoval } from './undoableRemoval';

/**
 * Befehle der Checklist. Jede Änderung trifft genau einen Punkt und geht direkt an den Server
 * (ADR 0002). Haken, Text und Reihenfolge erscheinen sofort und werden bei einem Fehler
 * zurückgenommen. Änderungen an demselben Punkt gehen nacheinander hinaus.
 */

const { inOrder, isBusy } = requestOrder();
let running = 0;

/** Liest erst neu, wenn nichts mehr unterwegs ist; sonst erschiene kurz ein älterer Stand. */
async function track<T>(command: () => Promise<T>): Promise<T> {
  running++;
  try {
    return await command();
  } finally {
    running--;
    if (running === 0) void queryClient.invalidateQueries({ queryKey: checklistQueryKey });
  }
}

function shownItem({ id, task }: ChecklistItem): ChecklistItem | undefined {
  return queryClient.getQueryData(checklistQuery(task).queryKey)?.find((item) => item.id === id);
}

/** Ändert die angezeigten Punkte: in der Task view und für die Aufgabenzeilen. */
async function show(
  taskId: string,
  update: (items: ChecklistItem[]) => ChecklistItem[],
): Promise<void> {
  // A read that is already running could bring back the state before this change.
  await queryClient.cancelQueries({ queryKey: checklistQueryKey });
  queryClient.setQueryData(checklistQuery(taskId).queryKey, (items) =>
    items ? checklistOf(update(items), taskId) : undefined,
  );
  queryClient.setQueryData(openChecklistsQuery.queryKey, (items) =>
    items ? update(items) : undefined,
  );
}

function put(item: ChecklistItem): Promise<void> {
  return show(item.task, (items) => [...items.filter(({ id }) => id !== item.id), item]);
}

function patchShown(item: ChecklistItem, patch: ChecklistPatch): Promise<void> {
  return show(item.task, (items) =>
    items.map((shown) => (shown.id === item.id ? { ...shown, ...patch } : shown)),
  );
}

/** Je Punkt mit laufenden Änderungen der letzte vom Server bestätigte Stand. */
const confirmed = new Map<string, { item: ChecklistItem; changes: number }>();

function change(item: ChecklistItem, patch: ChecklistPatch): Promise<boolean> {
  return track(async () => {
    const state = confirmed.get(item.id) ?? { item: shownItem(item) ?? item, changes: 0 };
    state.changes++;
    confirmed.set(item.id, state);
    await patchShown(item, patch);
    try {
      const saved = await inOrder(item.id, () => saveChecklistItem(item.id, patch));
      state.item = saved;
      // A later change or deletion of this item owns the display.
      if (!isBusy(item.id)) await patchShown(item, saved);
      return true;
    } catch {
      const shown = shownItem(item);
      const restored: ChecklistPatch = {};
      for (const field of Object.keys(patch) as (keyof ChecklistPatch)[]) {
        if (shown?.[field] === patch[field]) {
          Object.assign(restored, { [field]: state.item[field] });
        }
      }
      await patchShown(item, restored);
      return false;
    } finally {
      state.changes--;
      if (state.changes === 0) confirmed.delete(item.id);
    }
  });
}

async function changeOrReport(item: ChecklistItem, patch: ChecklistPatch): Promise<boolean> {
  const saved = await change(item, patch);
  if (!saved) showToast({ kind: 'notSaved' });
  return saved;
}

export function checkItem(item: ChecklistItem, done: boolean): Promise<boolean> {
  return changeOrReport(item, { done });
}

/** Ohne Toast: Bei einem Fehler bleibt der Text im Feld, dort steht auch die Meldung. */
export function renameItem(item: ChecklistItem, title: string): Promise<boolean> {
  return change(item, { title });
}

/** Reorder (GLOSSARY.md): zieht den Punkt an die Stelle `to` seiner Checklist. */
export async function reorderItem(item: ChecklistItem, to: number): Promise<void> {
  const items = queryClient.getQueryData(checklistQuery(item.task).queryKey) ?? [];
  const from = items.findIndex(({ id }) => id === item.id);
  const target = Math.min(to, items.length - 1);
  if (from === -1 || from === target) return;
  await changeOrReport(item, { position: positionForReorder(items, from, target) });
}

const removeWithUndo = undoableRemoval<ChecklistItem>({
  toast: 'checklistItemDeleted',
  title: (entry) => entry.title,
  remove: ({ id }) => inOrder(id, () => deleteChecklistItem(id)),
  load: ({ task }) => loadCurrent(checklistQuery(task)),
  drop: ({ id, task }) => show(task, (items) => items.filter((item) => item.id !== id)),
  undo: (deleted) =>
    track(async () => {
      // Items may have been added or reordered since, also on another device.
      const items = await loadCurrent(checklistQuery(deleted.task));
      const position = positionForUndo(items, deleted);
      await put(await undoDeleteChecklistItem({ ...deleted, position }));
    }),
});

export function removeItem(item: ChecklistItem): Promise<void> {
  return track(() => removeWithUndo(item));
}

export const checklistDraftKey = (taskId: string) => ['checklist-draft', taskId] as const;

/** Add item: das Eingabefeld am Ende der Checklist (addDraft.ts). */
export function checklistTarget(taskId: string): AddTarget {
  return {
    draftKey: checklistDraftKey(taskId),
    isListed: (id) =>
      queryClient.getQueryData(checklistQuery(taskId).queryKey)?.some((item) => item.id === id) ===
      true,
    add: (entry) => track(async () => put(await addChecklistItem(taskId, entry))),
  };
}
