import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';

import { projectProgressQuery } from './tasks';

vi.mock('./auth', () => ({ authenticatedRequest: (run: () => Promise<unknown>) => run() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it('verwirft den Projektfortschritt, sobald die letzte Ansicht geschlossen ist', async () => {
  const projects = [{ id: 'moving', done: 3, total: 7 }];
  const fetchProgress = vi.fn(() => Promise.resolve(Response.json({ projects })));
  vi.stubGlobal('fetch', fetchProgress);
  const client = new QueryClient();
  const observer = new QueryObserver(client, projectProgressQuery);
  const close = observer.subscribe(vi.fn());
  await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual(projects));
  expect(fetchProgress).toHaveBeenCalledWith(
    new URL('/api/taskroom/project-progress', location.origin).href,
    expect.objectContaining({ cache: 'no-store' }),
  );
  close();
  await vi.waitFor(() =>
    expect(client.getQueryData(projectProgressQuery.queryKey)).toBeUndefined(),
  );
});
