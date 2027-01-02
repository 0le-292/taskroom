import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

import { pb } from '@/lib/pb';
import { projectProgressQuery } from '@/lib/projectProgress';

import { useBoardUpdates } from './useBoardUpdates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Mit dem echten SDK: Nur die Verbindung und das Senden sind nachgebildet. */
class FakeEventSource extends EventTarget {
  static last: FakeEventSource;
  onerror: unknown = null;
  constructor() {
    super();
    FakeEventSource.last = this;
  }
  close(): void {
    // Nichts zu schließen.
  }
}
vi.stubGlobal('EventSource', FakeEventSource);

interface Sent {
  topics: string[];
  answer: () => void;
}
const sent: Sent[] = [];
vi.spyOn(pb, 'send').mockImplementation((_path, options) => {
  const { subscriptions } = options.body as { subscriptions: string[] };
  return new Promise((resolve) =>
    sent.push({ topics: subscriptions, answer: () => resolve(undefined) }),
  );
});

afterEach(async () => {
  await pb.realtime.unsubscribe();
  sent.length = 0;
});

function Probe({ scope }: { scope: 'list' | 'projects' | 'board' }): null {
  useBoardUpdates(scope);
  return null;
}

it('meldet ein Board auch dann für Tasks an, wenn es während der ersten Anmeldung aufgeht', async () => {
  const client = new QueryClient();
  const root = createRoot(document.createElement('div'));
  const show = (boardOpen: boolean) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Probe scope="list" />
          {boardOpen ? <Probe scope="board" /> : null}
        </QueryClientProvider>,
      );
      await Promise.resolve();
    });
  await show(false);
  FakeEventSource.last.dispatchEvent(new MessageEvent('PB_CONNECT', { lastEventId: 'client' }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.topics).not.toContain('tasks/*');

  // The board opens while the server still handles the first message.
  await show(true);
  sent[0]?.answer();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]?.topics).toEqual(expect.arrayContaining(['boards/*', 'tasks/*', 'blockers/*']));
  sent[1]?.answer();
  act(() => root.unmount());
});

it('hört auf dem Board auf Tasks, wenn die Project-Liste während der ersten Anmeldung zum Board wird', async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const root = createRoot(document.createElement('div'));
  const show = (scope: 'projects' | 'board') =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Probe scope={scope} />
        </QueryClientProvider>,
      );
      await Promise.resolve();
    });
  await show('projects');
  FakeEventSource.last.dispatchEvent(new MessageEvent('PB_CONNECT', { lastEventId: 'client' }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));

  // Both views use the same topics: The server needs no second message, the new listener does.
  await show('board');
  sent[0]?.answer();
  // The reads after connecting are over, so the next one can only come from the change below.
  await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 100));
  invalidate.mockClear();

  const data = JSON.stringify({ action: 'update', record: { id: 't1' } });
  FakeEventSource.last.dispatchEvent(new MessageEvent('tasks/*', { data }));
  await vi.waitFor(() =>
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: projectProgressQuery.queryKey }),
    ),
  );
  act(() => root.unmount());
});
