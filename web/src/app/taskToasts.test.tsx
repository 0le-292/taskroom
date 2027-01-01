import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { TaskPatch } from '@/lib/taskActions';
import type { Task } from '@/lib/tasks';

/**
 * Mehrere Undo an echten Befehlen und echten Meldungen (#138); nachgebildet ist nur der Server. Der ganze
 * Weg gegen den echten Server steht in web/tests/several-undo.spec.ts.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const update = vi.fn<(id: string, patch: TaskPatch) => Promise<Task>>();
const undoCompletion = vi.fn<(saved: Task) => Promise<{ task: Task; applied: boolean }>>();

vi.mock(import('@/lib/tasks'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    currentUserId: () => 'u1',
    undoCompletion,
    pbBackend: { ...original.pbBackend, update },
  };
});

const { queryClient } = await import('./queryClient');
const { worksetQueryKey } = await import('@/lib/tasks');
const { completeOpenTask, runAction } = await import('./taskCommands');
const { ToastBar } = await import('./ToastBar');

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: `Task ${id}`,
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    inbox_at: '2027-01-01 10:00:00.000Z',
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
    created: '2027-01-01 10:00:00.000Z',
    updated: '2027-01-01 10:00:00.000Z',
    ...fields,
  };
}
const done = (id: string) => task(id, { status: 'done', completed_at: '2027-01-01 12:00:00.000Z' });
const offline = () => Promise.reject(new Error('offline'));

let root: Root;
let host: HTMLElement;
const perform = (action: () => unknown) =>
  act(async () => {
    await action();
    await vi.advanceTimersByTimeAsync(0);
  });
const shown = () => [...host.querySelectorAll<HTMLElement>('[role="status"] .toast:not([inert])')];
const undoOf = (id: string) =>
  shown()
    .find((toast) => toast.textContent.includes(`Task ${id}`))
    ?.querySelector('button');
const open = () =>
  (queryClient.getQueryData<Task[]>(worksetQueryKey) ?? [])
    .filter(({ status }) => status === 'open')
    .map(({ id }) => id)
    .toSorted();

beforeEach(async () => {
  vi.useFakeTimers();
  update.mockReset().mockImplementation((id) => Promise.resolve(done(id)));
  undoCompletion
    .mockReset()
    .mockImplementation(({ id }) => Promise.resolve({ task: task(id), applied: true }));
  queryClient.clear();
  queryClient.setQueryData<Task[]>(
    worksetQueryKey,
    ['A', 'B', 'C'].map((id) => task(id)),
  );
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await perform(() => root.render(<ToastBar />));
});

afterEach(async () => {
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  await perform(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

it.each([
  ['älteste zuerst', ['A', 'B', 'C']],
  ['neueste zuerst', ['C', 'B', 'A']],
])('drei Tasks schnell abgehakt: jedes Undo holt genau seine zurück, %s', async (_, order) => {
  await perform(() => Promise.all(['A', 'B', 'C'].map((id) => runAction(id, 'complete'))));
  expect(open()).toEqual([]);
  expect(shown()).toHaveLength(3);

  for (const [index, id] of order.entries()) {
    await perform(() => undoOf(id)?.click());
    expect(undoCompletion).toHaveBeenCalledTimes(index + 1);
    expect(undoCompletion.mock.lastCall?.[0].id).toBe(id);
    expect(open()).toEqual(order.slice(0, index + 1).toSorted());
  }
  expect(shown()).toHaveLength(0);
});

it('gescheitertes Undo: Die anderen bleiben erreichbar', async () => {
  await perform(() => Promise.all(['A', 'B'].map((id) => runAction(id, 'complete'))));
  undoCompletion.mockImplementationOnce(offline);
  await perform(() => undoOf('A')?.click());
  expect(open()).toEqual(['C']);
  expect(shown().map((toast) => toast.textContent)).toEqual([
    expect.stringContaining('Task B'),
    // With three of them it must be clear which one is meant.
    expect.stringMatching(/^Not saved\..*Task A/),
  ]);
  await perform(() => undoOf('B')?.click());
  expect(open()).toEqual(['B', 'C']);
});

it('Complete in der geöffneten Task scheitert: „Completed“ bleibt nicht neben „Not saved“ stehen', async () => {
  await perform(() => runAction('A', 'complete'));
  update.mockImplementationOnce(offline);
  // This one offers Undo before the server has answered.
  await perform(() => completeOpenTask('B', () => undefined));
  expect(open()).toEqual(['B', 'C']);
  expect(undoOf('B')).toBeUndefined();
  // The one before is saved and keeps its Undo.
  expect(shown().map((toast) => toast.textContent)).toEqual([
    expect.stringContaining('Task A'),
    expect.stringContaining(t.toast.notSaved),
  ]);
  await perform(() => undoOf('A')?.click());
  expect(open()).toEqual(['A', 'B', 'C']);
});
