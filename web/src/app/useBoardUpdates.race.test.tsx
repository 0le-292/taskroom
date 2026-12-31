import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Task } from '@/lib/tasks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const subscribe =
  vi.fn<
    (topic: string, receive: (event: { action: string; record: Task }) => void) => Promise<never>
  >();
vi.mock(import('@/lib/pb'), async (importOriginal) => {
  const original = await importOriginal();
  original.pb.realtime.subscribe = subscribe as never;
  return original;
});

const { worksetQueryKey } = await import('@/lib/tasks');
const { queryClient } = await import('./queryClient');
const { useBoardUpdates } = await import('./useBoardUpdates');

const open = {
  id: 'plan',
  title: 'Plan the room',
  project: 'renovation',
  status: 'open',
  deleted_at: '',
  updated: '2026-12-31 10:00:00.000Z',
} as Task;
const done: Task = { ...open, status: 'done', updated: '2026-12-31 10:00:01.000Z' };

/** Every read of the Workset waits here until the test answers it. */
let answers: ((tasks: Task[]) => void)[] = [];

function Probe(): null {
  useQuery({
    queryKey: worksetQueryKey,
    queryFn: () => new Promise<Task[]>((resolve) => answers.push(resolve)),
  });
  useBoardUpdates('projects');
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  // Never connects, so that nothing but the event itself starts a read.
  subscribe.mockReset().mockReturnValue(new Promise<never>(() => undefined));
});
afterEach(() => {
  queryClient.clear();
  vi.useRealTimers();
});

it.each([
  ['die Liste gerade neu gelesen wird', [open]],
  ['die Liste noch zum ersten Mal lädt', undefined],
])('behält eine Änderung vom anderen Gerät, während %s', async (_, shown) => {
  if (shown) queryClient.setQueryData(worksetQueryKey, shown);
  const root = createRoot(document.createElement('div'));
  const wait = () => act(() => vi.advanceTimersByTimeAsync(100));
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  try {
    await wait();
    expect(answers).toHaveLength(1);

    // The other device completes the task after the server has read the list, but before it arrives.
    const receive = subscribe.mock.calls.find(([topic]) => topic === 'tasks/*')?.[1];
    receive?.({ action: 'update', record: done });
    await wait();
    answers[0]?.([open]);
    await wait();
    answers[1]?.([done]);
    await wait();

    expect(queryClient.getQueryData(worksetQueryKey)).toEqual([done]);
  } finally {
    act(() => root.unmount());
  }
});
