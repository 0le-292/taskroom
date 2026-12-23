import { queryOptions } from '@tanstack/react-query';

import { authenticatedRequest } from './auth';
import { checklistCollection, type ChecklistItem } from './checklist';
import { pb } from './pb';
import { createOnce, deleteForUndo } from './taskContent';

const items = pb.collection(checklistCollection);

/** Gemeinsamer Anfang aller Abfragen, die Checklist items halten. */
export const checklistQueryKey = ['checklist'] as const;

/** Die Punkte aller offenen Tasks, für „2/5“ in den Aufgabenzeilen. */
export const openChecklistsQuery = queryOptions({
  queryKey: [...checklistQueryKey, 'open'],
  queryFn: ({ signal }) =>
    authenticatedRequest(() =>
      items.getFullList<ChecklistItem>({
        filter: 'task.status = "open" && task.deleted_at = ""',
        signal,
      }),
    ),
});

/** Die Checklist einer Task, auch wenn sie erledigt ist. */
export function checklistQuery(taskId: string) {
  return queryOptions({
    queryKey: [...checklistQueryKey, 'task', taskId],
    queryFn: ({ signal }) =>
      authenticatedRequest(() =>
        items.getFullList<ChecklistItem>({
          filter: pb.filter('task = {:taskId}', { taskId }),
          sort: 'position,created,id',
          signal,
        }),
      ),
  });
}

export type ChecklistPatch = Partial<Pick<ChecklistItem, 'title' | 'done' | 'position'>>;

export interface NewChecklistItem {
  id: string;
  title: string;
  /** Der Text wurde nach einem früheren Versuch mit dieser ID geändert. */
  changed: boolean;
}

export function saveChecklistItem(id: string, patch: ChecklistPatch): Promise<ChecklistItem> {
  return authenticatedRequest(() => items.update<ChecklistItem>(id, patch));
}

/** Hängt einen Punkt an (die Stelle setzt der Server), wiederholbar nach einer verlorenen Antwort. */
export async function addChecklistItem(
  task: string,
  { id, title, changed }: NewChecklistItem,
): Promise<ChecklistItem> {
  const saved = await createOnce<ChecklistItem>(checklistCollection, { id, task, title });
  return changed && saved.title !== title ? saveChecklistItem(id, { title }) : saved;
}

/** Undo nach Löschen: derselbe Punkt mit Text und Haken an `position`. */
export function undoDeleteChecklistItem(item: ChecklistItem): Promise<ChecklistItem> {
  const { id, task, title, done, position } = item;
  return createOnce<ChecklistItem>(checklistCollection, { id, task, title, done, position });
}

export function deleteChecklistItem(id: string): Promise<ChecklistItem | undefined> {
  return deleteForUndo<ChecklistItem>('checklist-items', id);
}
