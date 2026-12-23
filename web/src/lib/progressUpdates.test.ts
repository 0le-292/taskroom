import { ClientResponseError } from 'pocketbase';
import { beforeEach, expect, it, vi } from 'vitest';

/** Server im Kleinen: speichert, kann aber Antworten verlieren. */
const server = vi.hoisted(() => ({
  records: new Map<string, { id: string; task: string; text: string }>(),
  offline: false,
}));

vi.mock('./auth', () => ({ authenticatedRequest: (run: () => unknown) => run() }));
vi.mock('./tasks', () => ({ currentUserId: () => 'u1' }));
vi.mock('./pb', () => {
  const answer = <T>(value: T): Promise<T> =>
    server.offline
      ? Promise.reject(new ClientResponseError({ status: 0 }))
      : Promise.resolve(value);
  return {
    pb: {
      collection: () => ({
        create: (record: { id: string; task: string; text: string }) => {
          if (server.records.has(record.id)) {
            return Promise.reject(new ClientResponseError({ status: 400 }));
          }
          server.records.set(record.id, record);
          return answer(record);
        },
        getOne: (id: string) => answer(server.records.get(id)),
        update: (id: string, patch: { text: string }) => {
          const saved = { ...server.records.get(id), ...patch } as {
            id: string;
            task: string;
            text: string;
          };
          server.records.set(id, saved);
          return answer(saved);
        },
      }),
    },
  };
});

const { addProgressUpdate } = await import('./progressUpdates');

beforeEach(async () => {
  server.records.clear();
  server.offline = true;
  await expect(
    addProgressUpdate('t1', { id: 'p1', text: 'Boxes ordered', changed: false }),
  ).rejects.toThrow();
  server.offline = false;
});

it('trägt nach verlorener Antwort den inzwischen geänderten Text nach', async () => {
  const saved = await addProgressUpdate('t1', { id: 'p1', text: 'Boxes delivered', changed: true });
  expect(saved.text).toBe('Boxes delivered');
  expect([...server.records.values()].map(({ text }) => text)).toEqual(['Boxes delivered']);
});

it('überschreibt beim unveränderten Wiederholen keine Bearbeitung vom zweiten Gerät', async () => {
  server.records.set('p1', { id: 'p1', task: 't1', text: 'Edited elsewhere' });
  const saved = await addProgressUpdate('t1', { id: 'p1', text: 'Boxes ordered', changed: false });
  expect(saved.text).toBe('Edited elsewhere');
});
