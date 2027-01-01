import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface CardEvent {
  action: string;
  record: { task: string };
}
const subscribe =
  vi.fn<(topic: string, receive: (event: CardEvent) => void) => Promise<() => Promise<void>>>();
vi.mock('./taskCommands', () => ({ reloadWorkset: vi.fn() }));
const { reloadWorkset } = await import('./taskCommands');
const { worksetQueryKey } = await import('@/lib/tasks');
vi.mock(import('@/lib/pb'), async (importOriginal) => {
  const original = await importOriginal();
  original.pb.realtime.subscribe = subscribe as never;
  return original;
});

const { useBoardUpdates } = await import('./useBoardUpdates');

function Probe(): null {
  useBoardUpdates('list');
  return null;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('verbindet sich erneut, wenn die erste Verbindung scheitert, etwa vor dem Start von Tailscale', async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  subscribe.mockRejectedValue(new Error('offline'));
  const root = createRoot(document.createElement('div'));
  await act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
    return Promise.resolve();
  });
  const first = subscribe.mock.calls.length;
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  expect(subscribe).toHaveBeenCalledTimes(first + 1);
  expect(invalidate).not.toHaveBeenCalled();

  subscribe.mockResolvedValue(() => Promise.resolve());
  await act(() => vi.advanceTimersByTimeAsync(5_100));
  expect(subscribe).toHaveBeenCalledTimes(first + 2);
  expect(invalidate).toHaveBeenCalled();

  act(() => root.unmount());
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(subscribe).toHaveBeenCalledTimes(first + 2);
});

it('lädt eine fehlende Aufgabe nach, wenn nur ihre neue Karte gemeldet wird', async () => {
  const client = new QueryClient();
  client.setQueryData(worksetQueryKey, [{ id: 'known' }]);
  subscribe.mockClear().mockResolvedValue(() => Promise.resolve());
  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
    await Promise.resolve();
  });
  try {
    const receive = subscribe.mock.calls.find(([topic]) => topic === 'cards/*')?.[1];
    if (!receive) throw new Error('Missing card subscription');
    receive({ action: 'create', record: { task: 'known' } });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(reloadWorkset).not.toHaveBeenCalled();
    receive({ action: 'create', record: { task: 'missing' } });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(reloadWorkset).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    client.clear();
  }
});

it('liest die Tasks nach einem Wiederverbinden neu, weil Repeat inzwischen eine angelegt haben kann', async () => {
  const client = new QueryClient();
  client.setQueryData(worksetQueryKey, []);
  subscribe.mockClear().mockResolvedValue(() => Promise.resolve());
  vi.mocked(reloadWorkset).mockClear();
  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
    await Promise.resolve();
  });
  try {
    const connected = subscribe.mock.calls.find(([topic]) => topic === 'PB_CONNECT')?.[1];
    if (!connected) throw new Error('Missing connection subscription');
    const event = { action: '', record: { task: '' } };
    connected(event);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(reloadWorkset).not.toHaveBeenCalled();
    connected(event);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(reloadWorkset).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
  }
});

it('gleicht eine Änderung vom zweiten Gerät direkt nach Undo auch in der Project-Liste ab', async () => {
  const { asOwnChange } = await import('./ownChanges');
  const client = new QueryClient();
  const task = { id: 'plan', project: 'renovation', title: 'Plan the room', status: 'open' };
  client.setQueryData(worksetQueryKey, [task]);
  subscribe.mockClear().mockResolvedValue(() => Promise.resolve());
  vi.mocked(reloadWorkset).mockClear();

  function ProjectProbe() {
    useBoardUpdates('projects');
    return null;
  }

  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ProjectProbe />
      </QueryClientProvider>,
    );
    await Promise.resolve();
  });
  try {
    // Exclude the initial catch-up when the subscription opens.
    await act(() => vi.advanceTimersByTimeAsync(100));
    vi.mocked(reloadWorkset).mockClear();
    const receive = subscribe.mock.calls.find(([topic]) => topic === 'tasks/*')?.[1];
    if (!receive) throw new Error('Missing task subscription');
    await asOwnChange(task.id, 'other', () => Promise.resolve());
    // The animation still remembers Undo when another device completes the same task.
    const record = { ...task, status: 'done', title: 'Review the plan', task: task.id };
    receive({ action: 'update', record });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(reloadWorkset).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    client.clear();
  }
});
