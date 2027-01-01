import { QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { Board, Column } from '@/lib/boards';
import { pb } from '@/lib/pb';
import { projectProgressQuery } from '@/lib/projectProgress';

/**
 * Add task auf dem Board (Spec M6, Story 4): Task und Card gehen getrennt zum Server. Scheitert nur die
 * Card, darf eine Korrektur am Titel keine zweite Task anlegen (ADR 0002).
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const captureNewTask = vi.fn<(id: string, title: string, project?: string) => Promise<void>>();
const renameTask = vi.fn<(id: string, title: string) => Promise<boolean>>();
const saveCards = vi.fn<() => Promise<unknown>>();
vi.mock('./taskCommands', () => ({
  captureNewTask,
  renameTask,
  inOrder: (_: string, request: () => Promise<unknown>) => request(),
}));
vi.mock(import('@/lib/auth'), async (importOriginal) => ({
  ...(await importOriginal()),
  authenticatedRequest: (run) => run(),
}));
vi.mock('./blockerContext', () => ({ useBlockerContext: () => ({ tasks: [] }) }));
vi.mock('./cardCommands', () => ({ saveCards, refreshCards: () => Promise.resolve() }));

const { BoardAddTask } = await import('./BoardAddTask');
const { withProjectProgressChange } = await import('./projectProgressCommands');
const { queryClient } = await import('./queryClient');

const base = { owner: 'u1', created: '', updated: '' };
const board: Board = { ...base, id: 'b1', project: 'p1', name: 'Umbau' };
const column: Column = { ...base, id: 'c1', board: 'b1', name: 'To do', sets: '', position: 1 };

/** Ausführen und abwarten, bis die Antworten verarbeitet sind. */
function perform(action: () => void): Promise<void> {
  return act(async () => {
    action();
    // TanStack Query meldet Änderungen erst nach einem Takt.
    await new Promise((resolve) => setTimeout(resolve));
  });
}

let root: Root;
let host: HTMLElement;

beforeEach(async () => {
  vi.clearAllMocks();
  queryClient.clear();
  captureNewTask.mockResolvedValue();
  renameTask.mockResolvedValue(true);
  saveCards.mockResolvedValue({});
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await perform(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <BoardAddTask
          board={board}
          column={column}
          data={{ boards: [board], columns: [column], cards: [] }}
          phone={false}
        />
      </QueryClientProvider>,
    );
  });
  await perform(() => host.querySelector('button')?.click());
});

afterEach(async () => {
  await perform(() => root.unmount());
  host.remove();
});

async function type(value: string): Promise<void> {
  const input = host.querySelector('input');
  if (!input) throw new Error('Feld fehlt');
  await perform(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit(): Promise<void> {
  await perform(() => host.querySelector('form')?.requestSubmit());
}

it('korrigiert den Titel derselben Task, wenn nur die Card gescheitert ist', async () => {
  saveCards.mockRejectedValueOnce(new Error('offline'));
  await type('Regale kaufn');
  await submit();
  expect(host.textContent).toContain(t.toast.notSaved);

  await type('Regale kaufen');
  await submit();
  expect(captureNewTask).toHaveBeenCalledTimes(1);
  expect(renameTask).toHaveBeenCalledExactlyOnceWith(
    captureNewTask.mock.calls[0]?.[0],
    'Regale kaufen',
  );
  expect(saveCards).toHaveBeenCalledTimes(2);
  expect(host.querySelector('input')?.value).toBe('');
});

it('benennt beim unveränderten zweiten Versuch nichts um', async () => {
  saveCards.mockRejectedValueOnce(new Error('offline'));
  await type('Regale kaufen');
  await submit();
  await submit();
  expect(captureNewTask).toHaveBeenCalledTimes(1);
  expect(renameTask).not.toHaveBeenCalled();
  expect(saveCards).toHaveBeenCalledTimes(2);
});

it('schickt die Korrektur auch dann, wenn schon das Anlegen ohne Antwort blieb', async () => {
  captureNewTask.mockRejectedValueOnce(new Error('offline'));
  await type('Regale kaufn');
  await submit();
  await type('Regale kaufen');
  await submit();
  const [first, second] = captureNewTask.mock.calls;
  expect(second).toEqual([first?.[0], 'Regale kaufen', 'p1']);
  expect(saveCards).toHaveBeenCalledTimes(1);
});

it('beginnt nach dem Leeren des Feldes eine neue Task', async () => {
  saveCards.mockRejectedValueOnce(new Error('offline'));
  await type('Regale kaufen');
  await submit();
  await type('');
  await type('Boden streichen');
  await submit();
  const [first, second] = captureNewTask.mock.calls;
  expect(second?.[0]).not.toBe(first?.[0]);
  expect(renameTask).not.toHaveBeenCalled();
});

it('liest den Fortschritt erst nach Task und Card neu, statt dazwischen zu beginnen und abzubrechen', async () => {
  // As in the app: each of the two writes counts as a change to the progress.
  captureNewTask.mockImplementation(() => withProjectProgressChange(() => Promise.resolve()));
  saveCards.mockImplementation(() => withProjectProgressChange(() => Promise.resolve({})));
  const signals: AbortSignal[] = [];
  const send = vi.spyOn(pb, 'send').mockImplementation(async (_path, options) => {
    signals.push(options.signal!);
    await new Promise((resolve) => setTimeout(resolve));
    return { projects: [] };
  });
  const stop = new QueryObserver(queryClient, projectProgressQuery).subscribe(() => undefined);
  await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
  signals.length = 0;

  await type('Regale kaufen');
  await submit();
  await vi.waitFor(() => expect(saveCards).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
  expect(signals.map((signal) => signal.aborted)).toEqual([false]);
  stop();
  send.mockRestore();
});
