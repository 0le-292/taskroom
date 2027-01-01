import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChecklistItem } from '@/lib/checklist';
import type * as ChecklistItems from '@/lib/checklistItems';
import type { NewEntry } from '@/lib/taskContent';

const server = vi.hoisted(() => ({
  list: vi.fn<() => Promise<ChecklistItem[]>>(),
  add: vi.fn<(task: string, add: NewEntry) => Promise<ChecklistItem>>(),
  save: vi.fn<(id: string, patch: ChecklistItems.ChecklistPatch) => Promise<ChecklistItem>>(),
  remove: vi.fn<(id: string) => Promise<ChecklistItem | undefined>>(),
  undoDelete: vi.fn<(item: ChecklistItem) => Promise<ChecklistItem>>(),
}));
const showToast = vi.hoisted(() =>
  vi.fn<(toast: { kind: string; title?: string; undo?: () => void }) => void>(),
);

vi.mock('./toast', () => ({ showToast }));
vi.mock(import('@/lib/checklistItems'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    checklistQuery: ((taskId: string) => ({
      ...original.checklistQuery(taskId),
      queryFn: server.list,
      retry: false,
    })) as unknown as typeof ChecklistItems.checklistQuery,
    addChecklistItem: server.add,
    saveChecklistItem: server.save,
    deleteChecklistItem: server.remove,
    undoDeleteChecklistItem: server.undoDelete,
  };
});

const { queryClient } = await import('./queryClient');
const { checkItem, checklistDraftKey, checklistTarget, removeItem, renameItem, reorderItem } =
  await import('./checklistCommands');
const { changeAddDraft, submitAddDraft } = await import('./addDraft');

const changeChecklistDraft = (id: string, text: string) =>
  changeAddDraft(checklistTarget(id), text);
const submitChecklistDraft = (id: string) => submitAddDraft(checklistTarget(id));

function item(id: string, position: number, fields: Partial<ChecklistItem> = {}): ChecklistItem {
  return {
    id,
    owner: 'u1',
    task: 't1',
    title: id,
    done: false,
    position,
    created: '2026-12-20 10:00:00.000Z',
    updated: '2026-12-20 10:00:00.000Z',
    ...fields,
  };
}

const a = item('a', 1);
const b = item('b', 2, { done: true });
const key = ['checklist', 'task', 't1'];
const lost = () => Promise.reject(new Error('Antwort verloren'));
const shown = () => queryClient.getQueryData<ChecklistItem[]>(key) ?? [];
const openItems = () => queryClient.getQueryData<ChecklistItem[]>(['checklist', 'open']) ?? [];
const draft = () =>
  queryClient.getQueryData<{ text: string; failed: boolean }>(checklistDraftKey('t1'));
const toast = () => showToast.mock.lastCall?.[0];

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  queryClient.setQueryData(key, [a, b]);
  queryClient.setQueryData(['checklist', 'open'], [a, b, item('x', 1, { task: 't2' })]);
});

describe('Abhaken und Umbenennen', () => {
  it('zeigt den Haken sofort, in der Task view und für die Aufgabenzeile', async () => {
    let answer: (saved: ChecklistItem) => void = () => undefined;
    server.save.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const saving = checkItem(a, true);
    await vi.waitFor(() => expect(shown()[0]?.done).toBe(true));
    expect(openItems()[0]?.done).toBe(true);
    answer({ ...a, done: true });
    expect(await saving).toBe(true);
    expect(server.save).toHaveBeenCalledExactlyOnceWith('a', { done: true });
  });

  it('nimmt einen nicht gespeicherten Haken zurück und meldet es', async () => {
    server.save.mockImplementation(lost);
    await checkItem(a, true);
    expect(shown()[0]?.done).toBe(false);
    expect(toast()).toEqual({ kind: 'notSaved' });
  });

  it('sendet Änderungen an einem Punkt nacheinander; die letzte gilt', async () => {
    const answers: (() => void)[] = [];
    server.save.mockImplementation(
      (_id, patch) => new Promise((resolve) => answers.push(() => resolve({ ...a, ...patch }))),
    );
    const first = checkItem(a, true);
    const second = checkItem(a, false);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    expect(shown()[0]?.done).toBe(false);
    answers[0]?.();
    await first;
    expect(shown()[0]?.done).toBe(false);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]?.();
    await second;
    expect(shown()[0]?.done).toBe(false);
  });

  it('zeigt nach zwei gescheiterten Klicks wieder den gespeicherten Haken', async () => {
    let fail = (): void => undefined;
    server.save.mockReturnValueOnce(
      new Promise((_, reject) => (fail = () => reject(new Error('Antwort verloren')))),
    );
    server.save.mockImplementation(lost);
    const first = checkItem(a, true);
    await vi.waitFor(() => expect(shown()[0]?.done).toBe(true));
    const second = checkItem(a, false);
    await vi.waitFor(() => expect(shown()[0]?.done).toBe(false));
    fail();
    await Promise.all([first, second]);
    expect(shown()[0]?.done).toBe(false);
  });

  it('meldet ein gescheitertes Umbenennen an das Feld, das den Text behält', async () => {
    server.save.mockImplementation(lost);
    expect(await renameItem(a, 'Neu')).toBe(false);
    expect(shown()[0]?.title).toBe('a');
    expect(showToast).not.toHaveBeenCalled();
  });
});

it('Umsortieren ändert nur die Position des gezogenen Punkts', async () => {
  const c = item('c', 3);
  queryClient.setQueryData(key, [a, b, c]);
  server.save.mockResolvedValue({ ...c, position: 1.5 });
  await reorderItem(c, 1);
  expect(server.save).toHaveBeenCalledExactlyOnceWith('c', { position: 1.5 });
  expect(shown().map(({ id }) => id)).toEqual(['a', 'c', 'b']);
});

describe('Anlegen', () => {
  it('leert das Feld sofort und legt schnell getippte Punkte der Reihe nach an', async () => {
    server.add.mockImplementation((task, add) =>
      Promise.resolve(item(add.id, server.add.mock.calls.length + 2, { task, title: add.title })),
    );
    changeChecklistDraft('t1', '  Kisten  ');
    const saving = submitChecklistDraft('t1');
    expect(draft()?.text).toBe('');
    changeChecklistDraft('t1', 'Klebeband');
    await Promise.all([saving, submitChecklistDraft('t1')]);
    expect(shown().map(({ title }) => title)).toEqual(['a', 'b', 'Kisten', 'Klebeband']);
  });

  it('behält alles Getippte bei Netzfehler und wiederholt mit derselben ID', async () => {
    server.add.mockImplementation(lost);
    changeChecklistDraft('t1', 'Kisten');
    const saving = submitChecklistDraft('t1');
    changeChecklistDraft('t1', 'Klebeband');
    expect(await saving).toBe(false);
    expect(draft()).toMatchObject({ text: 'Kisten Klebeband', failed: true });
    const id = server.add.mock.lastCall?.[1].id;

    changeChecklistDraft('t1', 'Kisten');
    await submitChecklistDraft('t1');
    expect(server.add).toHaveBeenLastCalledWith('t1', { id, title: 'Kisten', changed: false });

    changeChecklistDraft('t1', 'Große Kisten');
    server.add.mockResolvedValue(item(id ?? '', 3, { title: 'Große Kisten' }));
    await submitChecklistDraft('t1');
    expect(server.add).toHaveBeenLastCalledWith('t1', { id, title: 'Große Kisten', changed: true });
    expect(draft()).toMatchObject({ text: '', failed: false });
  });

  it('legt aus Leerzeichen nichts an', async () => {
    changeChecklistDraft('t1', '   ');
    await submitChecklistDraft('t1');
    expect(server.add).not.toHaveBeenCalled();
  });
});

describe('Löschen und Undo', () => {
  it('stellt B zwischen A und dem inzwischen angehängten C wieder her', async () => {
    server.remove.mockResolvedValue(b);
    server.list.mockResolvedValue([a]);
    await removeItem(b);
    expect(shown()).toEqual([a]);
    expect(openItems().map(({ id }) => id)).toEqual(['a', 'x']);
    expect(toast()).toMatchObject({ kind: 'checklistItemDeleted' });

    // C is only known to the server, for example added on the iPhone.
    const c = item('c', 2);
    server.list.mockResolvedValue([a, c]);
    server.undoDelete.mockImplementation((undone) => {
      server.list.mockResolvedValue([a, undone, c]);
      return Promise.resolve(undone);
    });
    toast()?.undo?.();
    await vi.waitFor(() => expect(shown().map(({ id }) => id)).toEqual(['a', 'b', 'c']));
    expect(server.undoDelete).toHaveBeenCalledExactlyOnceWith({ ...b, position: 1.5 });
  });

  it('bietet ein gescheitertes Undo erneut an', async () => {
    server.remove.mockResolvedValue(b);
    server.list.mockResolvedValue([a]);
    await removeItem(b);
    server.list.mockImplementation(lost);
    toast()?.undo?.();
    await vi.waitFor(() => expect(toast()?.kind).toBe('notSaved'));
    expect(toast()?.undo).toBeTypeOf('function');
  });
});

it('nennt in der Meldung den gelöschten Punkt, auch wenn Undo scheitert (#138)', async () => {
  const boxes = item('b', 2, { title: 'Kartons besorgen' });
  server.remove.mockResolvedValue(boxes);
  await removeItem(boxes);
  expect(toast()).toMatchObject({ kind: 'checklistItemDeleted', title: 'Kartons besorgen' });

  server.list.mockImplementation(lost);
  toast()?.undo?.();
  await vi.waitFor(() => expect(toast()?.kind).toBe('notSaved'));
  expect(toast()).toMatchObject({ title: 'Kartons besorgen' });
});
