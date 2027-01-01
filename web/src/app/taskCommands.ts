import type { DueChoice } from '@/lib/dueDate';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { isConflict } from '@/lib/errors';
import { toTimestamp } from '@/lib/format';
import { nextDueDate, type RepeatFields } from '@/lib/repeat';
import {
  assignPatch,
  backToInboxPatch,
  captureTask,
  isUndoable,
  patchFor,
  snoozePatch,
  todayMarkPatch,
  undoApplies,
  undoPatchFor,
  undoMoveApplies,
  waitPatch,
  type AssignTarget,
  type SnoozeChoice,
  type TaskAction,
  type TaskPatch,
  type UndoableAction,
} from '@/lib/taskActions';
import {
  allDoneQuery,
  currentUserId,
  pbBackend,
  taskQuery,
  taskSearchQueryKey,
  undoSavedMove,
  undoCompletion,
  worksetQueryKey,
  type Task,
} from '@/lib/tasks';
import { withTimeLimit } from '@/lib/timeLimit';
import { allDoneOf, patchTask, withTask } from '@/lib/workset';

import type { AddTarget } from './addDraft';
import { refreshBlockers } from './blockerCommands';
import { asOwnChange } from './ownChanges';
import { showProjectProgressChange, withProjectProgressChange } from './projectProgressCommands';
import { queryClient } from './queryClient';
import { requestOrder } from './requestOrder';
import { changeToast, dismissToast, showToast } from './toast';

/**
 * Befehle der Oberflaeche. Änderungen gehen direkt an den Server (ADR 0002) und treffen jeweils
 * genau eine Task. Move übernimmt die vom Server bestätigten Felder.
 *
 * Änderungen derselben Task werden nacheinander gesendet, damit jede Serverantwort auch die
 * vorigen Änderungen enthält. Andere Tasks können gleichzeitig gespeichert werden.
 */

/** Auch die Befehle an Cards ändern Tasks und reihen sich hier ein (cardCommands.ts). */
const { inOrder, isBusy } = requestOrder();
export { inOrder };
type SaveTask = (before: Task | undefined, signal: AbortSignal) => Promise<Task | undefined>;

function read(): Task[] {
  return queryClient.getQueryData<Task[]>(worksetQueryKey) ?? [];
}

function write(update: (tasks: Task[]) => Task[]): void {
  queryClient.setQueryData<Task[]>(worksetQueryKey, (tasks) => tasks && update(tasks));
}

let savesRunning = 0;
let worksetOutdated = false;

/**
 * Reads the Workset again, because the server may have changed other tasks too (a freed task moves to the
 * top). Waits for running saves: a list read now would briefly take back what they already show.
 */
export function reloadWorkset(): void {
  worksetOutdated = savesRunning > 0;
  if (!worksetOutdated) void queryClient.invalidateQueries({ queryKey: worksetQueryKey });
}

/** Stops a running read, which may miss the change being saved. `saveChange` starts it again. */
async function interruptWorkset(): Promise<void> {
  if (queryClient.isFetching({ queryKey: worksetQueryKey })) worksetOutdated = true;
  await queryClient.cancelQueries({ queryKey: worksetQueryKey });
}

async function refreshTaskSearch(): Promise<void> {
  const searchQueries = { queryKey: taskSearchQueryKey };
  // An initial search has no cached data, so invalidating alone would reuse its in-flight request.
  await queryClient.cancelQueries(searchQueries);
  await queryClient.invalidateQueries(searchQueries);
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

/**
 * Aktualisiert genau eine Task und liefert die bestätigte Fassung oder undefined bei Fehler. Mit
 * `leaving` geht die Änderung sofort hinaus, auch wenn eine frühere noch läuft: Die Seite wird
 * vielleicht geschlossen.
 */
function change(
  id: string,
  save: SaveTask,
  previewPatch?: TaskPatch,
  leaving = false,
  changesProgress = false,
): Promise<Task | undefined> {
  const run = () => saveChange(id, save, previewPatch, changesProgress);
  return asOwnChange(id, previewPatch?.status === 'done' ? 'complete' : 'other', () =>
    inOrder(id, () => (changesProgress ? withProjectProgressChange(run) : run()), { leaving }),
  );
}

async function saveChange(
  id: string,
  save: SaveTask,
  previewPatch?: TaskPatch,
  changesProgress = false,
): Promise<Task | undefined> {
  savesRunning++;
  try {
    return await saveAndShow(id, save, previewPatch, changesProgress);
  } finally {
    savesRunning--;
    if (worksetOutdated) reloadWorkset();
  }
}

async function saveAndShow(
  id: string,
  save: SaveTask,
  previewPatch?: TaskPatch,
  changesProgress = false,
): Promise<Task | undefined> {
  if (queryClient.getQueryData(worksetQueryKey) !== undefined) await interruptWorkset();

  const before = read().find((task) => task.id === id);
  const shown = previewPatch === undefined ? undefined : preview(previewPatch);
  const progressBefore = changesProgress
    ? (before ??
      queryClient.getQueryData(taskQuery(id).queryKey) ??
      queryClient.getQueryData(allDoneQuery.queryKey)?.find((task) => task.id === id) ??
      undefined)
    : undefined;
  const progressShown = progressBefore && shown ? { ...progressBefore, ...shown } : progressBefore;
  if (progressBefore) showProjectProgressChange(progressBefore, progressShown);
  if (shown !== undefined) {
    write((tasks) => patchTask(tasks, id, shown));
  }

  try {
    const saved = await withTimeLimit((signal) => save(before, signal));
    if (saved !== undefined) {
      // Eine während des Speicherns gestartete Abfrage kann noch den alten Stand liefern.
      const { queryKey: detailKey } = taskQuery(id);
      await Promise.all([
        interruptWorkset(),
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries({ queryKey: allDoneQuery.queryKey }),
      ]);
      queryClient.setQueryData(detailKey, saved);
      queryClient.setQueryData<Task[]>(allDoneQuery.queryKey, (tasks) =>
        tasks === undefined ? undefined : allDoneOf(withTask(tasks, saved)),
      );
      void queryClient.invalidateQueries({ queryKey: allDoneQuery.queryKey });
      if (progressShown) showProjectProgressChange(progressShown, saved);
      if (queryClient.getQueryData(worksetQueryKey) === undefined) worksetOutdated = true;
      else write((tasks) => withTask(tasks, saved));
      void refreshTaskSearch();
    }
    return saved;
  } catch {
    if (progressBefore) showProjectProgressChange(progressShown, progressBefore);
    // Nicht gespeichert: nur die eigenen Felder zurücknehmen.
    if (before !== undefined && shown !== undefined) {
      const restored: Partial<Task> = {};
      for (const field of Object.keys(shown) as (keyof Task)[]) {
        Object.assign(restored, { [field]: before[field] });
      }
      write((tasks) => patchTask(tasks, id, restored));
    }
    return undefined;
  }
}

function update(id: string, patch: TaskPatch, optimistic = true): Promise<Task | undefined> {
  return change(
    id,
    (_, signal) => pbBackend.update(id, patch, signal),
    optimistic ? patch : undefined,
    false,
    patch.status !== undefined || patch.deleted_at !== undefined || patch.project !== undefined,
  );
}

export async function assignTask(id: string, target: AssignTarget): Promise<boolean> {
  const saved = await update(id, assignPatch(target), false);
  // The server removes the pairs that do not fit the new Project, which can free other tasks.
  if (saved) refreshBlockers();
  return saved !== undefined;
}

export async function moveTask(id: string, choice: 'waiting' | SnoozeChoice): Promise<boolean> {
  const action = choice === 'waiting' ? 'waiting' : 'snoozed';
  const patch = choice === 'waiting' ? waitPatch() : snoozePatch(choice);
  let before: Task | undefined;
  const saved = await change(id, async (worksetTask, signal) => {
    const task = worksetTask ?? (await pbBackend.getOne(id, signal));
    if (task.status !== 'open' || task.deleted_at !== '' || task.availability !== 'available') {
      return;
    }
    before = task;
    return pbBackend.update(id, patch, signal);
  });
  if (before === undefined || saved === undefined || !undoMoveApplies(saved, action)) {
    return false;
  }

  const original = before;
  showToast({
    kind: action,
    title: saved.title,
    undo: () => void undoMove(original, saved),
  });
  return true;
}

async function undoMove(before: Task, saved: Task): Promise<void> {
  let applied = false;
  const current = await change(saved.id, async (_, signal) => {
    const result = await undoSavedMove(before, saved, signal);
    applied = result.applied;
    return result.task;
  });
  if (current === undefined) {
    showToast({ kind: 'notSaved', title: saved.title });
  } else if (!applied) {
    showToast({ kind: 'undoUnavailable' });
  }
}

export async function backToInbox(id: string): Promise<void> {
  if ((await update(id, backToInboxPatch(), false)) === undefined) {
    showToast({ kind: 'notSaved' });
  }
}

export async function setTodayMark(id: string, marked: boolean): Promise<void> {
  if ((await update(id, todayMarkPatch(marked), false)) === undefined) {
    showToast({ kind: 'notSaved' });
  }
}

/** Umbenennen (Spec M1, User Story 12). */
export async function renameTask(id: string, title: string): Promise<boolean> {
  return (await update(id, { title })) !== undefined;
}

/** `conflict`: Inzwischen ist eine andere Fassung (`note`) gespeichert; sie bleibt stehen. */
export type NoteResult =
  { kind: 'saved' } | { kind: 'failed' } | { kind: 'conflict'; note: string };

/** Speichert eine Note, die auf einem der Texte `bases` aufbaut (noteDraft.ts). */
export async function saveTaskNote(
  id: string,
  { note, bases, leaving }: { note: string; bases: string[]; leaving: boolean },
): Promise<NoteResult> {
  let conflict = false;
  const task = await change(
    id,
    async (_, signal) => {
      try {
        return await pbBackend.update(id, { note, note_bases: bases }, signal);
      } catch (error) {
        if (!isConflict(error)) throw error;
        conflict = true;
        return pbBackend.getOne(id, signal);
      }
    },
    undefined,
    leaving,
  );
  if (task === undefined) return { kind: 'failed' };
  return conflict ? { kind: 'conflict', note: task.note } : { kind: 'saved' };
}

/** Holt den neuesten Stand einer Task, bevor sie bearbeitet wird. */
export function refreshTask(id: string): void {
  void queryClient.invalidateQueries({ queryKey: worksetQueryKey });
  void queryClient.invalidateQueries({ queryKey: taskQuery(id).queryKey });
}

export async function saveTaskDueDate(id: string, choice: DueChoice): Promise<boolean> {
  return (await update(id, { due_date: choice }, false)) !== undefined;
}

export async function saveRepeat(
  id: string,
  patch: Partial<Pick<RepeatFields, 'repeat' | 'show_in_inbox'>>,
): Promise<boolean> {
  return (await update(id, patch, false)) !== undefined;
}

export function currentTask(id: string) {
  return read().find((task) => task.id === id) ?? queryClient.getQueryData(taskQuery(id).queryKey);
}

export function completionDate(id: string) {
  const task = currentTask(id);
  return task ? nextDueDate(task) : null;
}

/** Eine zurückgeholte Task bringt ihre Checklist mit; der Zähler „2/5“ braucht deren Punkte. */
function refreshOpenChecklists(): void {
  void queryClient.invalidateQueries({ queryKey: openChecklistsQuery.queryKey });
}

/** Offer Undo even while the server is still processing Complete. */
export async function completeOpenTask(
  id: string,
  onUndo: (undoing: Promise<void>) => void,
): Promise<boolean> {
  // Blurring the title may already be saving a rename. Keep writes in order, but
  // remove the Task from the Inbox now, before the queued write starts its own preview.
  const patch = patchFor('complete');
  const queued = isBusy(id) ? preview(patch) : undefined;
  if (queued) write((tasks) => patchTask(tasks, id, queued));
  const saving = update(id, patch);
  const nextDate = completionDate(id);
  const toast = showToast({
    kind: 'completed',
    title: currentTask(id)?.title,
    nextDate,
    undo: () => {
      onUndo(saving.then((saved) => saved && undo(saved, 'complete')));
    },
  });
  const saved = await saving;
  if (!saved) {
    dismissToast(toast);
    // When both writes fail, the normal rollback may still contain our early preview.
    if (queued && read().find((task) => task.id === id)?.completed_at === queued.completed_at) {
      write((tasks) => patchTask(tasks, id, preview(patchFor('reopen'))));
    }
    showToast({ kind: 'notSaved' });
  } else if (saved.project || saved.next_task) reloadWorkset();
  if (saved?.next_task) refreshOpenChecklists();
  // Repeat or the task itself was removed on another device: promise nothing that does not exist.
  else if (saved && nextDate) changeToast(toast, { nextDate: null });
  return saved !== undefined;
}

/** Complete, Reopen, Delete oder Restore an genau einer Task. */
export async function runAction(id: string, action: TaskAction): Promise<void> {
  const nextDate = action === 'complete' ? completionDate(id) : null;
  const ok = await update(id, patchFor(action));
  if (!ok) {
    showToast({ kind: 'notSaved' });
    return;
  }
  if (!isUndoable(action)) refreshOpenChecklists();
  else {
    // Complete and Delete can also change inbox_at on other tasks.
    if (ok.project || ok.next_task) reloadWorkset();
    if (ok.next_task) refreshOpenChecklists();
    showToast({
      title: ok.title,
      nextDate: ok.next_task ? nextDate : null,
      kind: action === 'complete' ? 'completed' : 'deleted',
      undo: () => void undo(ok, action),
    });
  }
}

/** Undo: die gezielte Gegenaktion an dieser einen Task (GLOSSARY.md, Undo). */
async function undo(saved: Task, action: UndoableAction): Promise<void> {
  const { id } = saved;
  if (action === 'complete') {
    let applied = false;
    const current = await change(
      id,
      async (_, signal) => {
        const result = await undoCompletion(saved, signal);
        applied = result.applied;
        return result.task;
      },
      // Nur die Anzeige. Ob es gilt, entscheidet die Antwort des Servers.
      undoPatchFor(action),
      false,
      true,
    );
    reloadWorkset();
    refreshOpenChecklists();
    if (!current) showToast({ kind: 'notSaved', title: saved.title });
    else if (!applied) showToast({ kind: 'undoCompleteUnavailable' });
    return;
  }
  const task =
    read().find((task) => task.id === id) ??
    queryClient.getQueryData(taskQuery(id).queryKey) ??
    undefined;
  if (!undoApplies(task, action)) {
    return;
  }
  const ok = await update(id, undoPatchFor(action));
  if (ok) refreshOpenChecklists();
  else showToast({ kind: 'notSaved', title: saved.title });
}

/** Erfassen mit der ID aus der App; die neue Task steht danach oben in der Inbox. */
export async function captureNewTask(id: string, title: string, project?: string): Promise<void> {
  const task = { id, owner: currentUserId(), title, ...(project ? { project } : {}) };
  const run = async () =>
    showCaptured(await withTimeLimit((signal) => captureTask(pbBackend, task, signal)));
  await asOwnChange(id, 'other', () => (project ? withProjectProgressChange(run) : run()));
}

async function showCaptured(saved: Task): Promise<void> {
  // Ein laufendes Nachladen kann aelter sein als die neue Task und sie beim Eintreffen verdraengen.
  // Es wird abgebrochen und nach dem Einsetzen neu gestartet; das Ergebnis kennt die Task dann.
  const state = queryClient.getQueryState(worksetQueryKey);
  const reload = state?.status !== 'success' || state.fetchStatus === 'fetching';
  await queryClient.cancelQueries({ queryKey: worksetQueryKey });
  if (queryClient.getQueryState(worksetQueryKey)?.status === 'success') {
    write((tasks) => withTask(tasks, saved));
  }
  void refreshTaskSearch();
  // Not awaited: the task is saved, a slow list must not hold up the next one.
  if (reload) void queryClient.invalidateQueries({ queryKey: worksetQueryKey });
}

const isListed = (id: string): boolean => read().some((task) => task.id === id);

/** Zeigt eine Task, die trotz Fehlermeldung angekommen ist: Weitertippen meint dann eine neue. */
async function showIfArrived(id: string): Promise<void> {
  try {
    const task = await withTimeLimit((signal) => pbBackend.getOne(id, signal));
    // A retry may have been faster, and may have changed the title.
    if (!isListed(id)) await showCaptured(task);
  } catch {
    // Not arrived, or still no connection. The field already shows that it is not saved.
  }
}

/** Add task: das Eingabefeld am Ende der Project view (addDraft.ts). */
export function projectTarget(projectId: string): AddTarget {
  return {
    draftKey: ['task-draft', projectId],
    isListed,
    add: async ({ id, title }) => {
      try {
        await captureNewTask(id, title, projectId);
      } catch (error) {
        void showIfArrived(id);
        throw error;
      }
    },
  };
}
