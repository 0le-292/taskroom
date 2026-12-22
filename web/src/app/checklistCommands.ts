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
  restoreChecklistItem,
  saveChecklistItem,
  type ChecklistPatch,
  type NewChecklistItem,
} from '@/lib/checklistItems';
import { newTaskId } from '@/lib/taskActions';

import { queryClient } from './queryClient';
import { showToast } from './toast';
import { loadCurrent, undoableRemoval } from './undoableRemoval';

/**
 * Befehle der Checklist. Jede Änderung trifft genau einen Punkt und geht direkt an den Server
 * (ADR 0002). Haken, Text und Reihenfolge erscheinen sofort und werden bei einem Fehler
 * zurückgenommen. Änderungen an demselben Punkt gehen nacheinander hinaus.
 */

/** Je Punkt der zuletzt abgeschickte Auftrag. */
const lastRequest = new Map<string, Promise<unknown>>();
let running = 0;

async function inOrder<T>(id: string, request: () => Promise<T>): Promise<T> {
  const previous = lastRequest.get(id);
  const current = previous ? previous.then(request, request) : request();
  lastRequest.set(id, current);
  try {
    return await current;
  } finally {
    if (lastRequest.get(id) === current) lastRequest.delete(id);
  }
}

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
      if (!lastRequest.has(item.id)) await patchShown(item, saved);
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
  remove: ({ id }) => inOrder(id, () => deleteChecklistItem(id)),
  load: ({ task }) => loadCurrent(checklistQuery(task)),
  drop: ({ id, task }) => show(task, (items) => items.filter((item) => item.id !== id)),
  restore: (deleted) =>
    track(async () => {
      // Items may have been added or moved since, also on another device.
      const items = await loadCurrent(checklistQuery(deleted.task));
      const position = positionForUndo(items, deleted);
      await put(await restoreChecklistItem({ ...deleted, position }));
    }),
});

export function removeItem(item: ChecklistItem): Promise<void> {
  return track(() => removeWithUndo(item));
}

/** Das Eingabefeld am Ende einer Checklist. Bleibt für die Sitzung erhalten, auch beim Wechseln. */
export interface ChecklistDraft {
  text: string;
  /** Abgeschickt, der Reihe nach; der erste ist gerade unterwegs. */
  sending: NewChecklistItem[];
  /** Gescheiterter Versuch, der auf dem Server doch angekommen sein kann. */
  retry?: NewChecklistItem | undefined;
  failed: boolean;
  /** Zählt, wie oft Abgeschicktes ins Feld zurückkam; das Feld übernimmt dann `text`. */
  returned: number;
}

export const checklistDraftKey = (taskId: string) => ['checklist-draft', taskId] as const;
const emptyDraft: ChecklistDraft = { text: '', sending: [], failed: false, returned: 0 };

function patchDraft(
  taskId: string,
  patch: (draft: ChecklistDraft) => Partial<ChecklistDraft>,
): ChecklistDraft {
  const draft = queryClient.getQueryData<ChecklistDraft>(checklistDraftKey(taskId)) ?? emptyDraft;
  const next = { ...draft, ...patch(draft) };
  queryClient.setQueryData<ChecklistDraft>(checklistDraftKey(taskId), next);
  return next;
}

export function changeChecklistDraft(taskId: string, text: string): void {
  const items = queryClient.getQueryData(checklistQuery(taskId).queryKey);
  patchDraft(taskId, ({ retry, failed }) => {
    // Emptied, or the earlier attempt is in the list after all: further typing is a new item.
    const settled = text === '' || items?.some(({ id }) => id === retry?.id);
    return settled ? { text, retry: undefined, failed: false } : { text, retry, failed };
  });
}

/**
 * Legt den Text als Punkt an und macht das Feld sofort für den nächsten frei. Scheitert ein Punkt,
 * kommt alles noch nicht Gespeicherte zurück ins Feld. Meldet, ob alles gespeichert wurde.
 */
export async function submitChecklistDraft(taskId: string): Promise<boolean> {
  const draft = queryClient.getQueryData<ChecklistDraft>(checklistDraftKey(taskId));
  const title = draft?.text.trim();
  if (!draft || !title) return true;

  const { retry } = draft;
  const added: NewChecklistItem = {
    id: retry?.id ?? newTaskId(),
    title,
    changed: retry !== undefined && (retry.changed || retry.title !== title),
  };
  patchDraft(taskId, ({ sending }) => ({
    text: '',
    sending: [...sending, added],
    retry: undefined,
    failed: false,
  }));
  // The submission that is already running also sends this one.
  if (draft.sending.length > 0) return true;

  return track(async () => {
    let next: NewChecklistItem | undefined = added;
    while (next) {
      const current: NewChecklistItem = next;
      try {
        await put(await addChecklistItem(taskId, current));
      } catch {
        patchDraft(taskId, ({ text, sending, returned }) => ({
          text: [...sending.map((item) => item.title), text.trim()].filter(Boolean).join(' '),
          sending: [],
          retry: current,
          failed: true,
          returned: returned + 1,
        }));
        return false;
      }
      next = patchDraft(taskId, ({ sending }) => ({ sending: sending.slice(1) })).sending[0];
    }
    return true;
  });
}
