import { ClientResponseError } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TaskPatch } from '@/lib/taskActions';
import type { Task } from '@/lib/tasks';

/**
 * Befehle gegen den Arbeitsbestand: Jede Aenderung erscheint sofort, die Antwort des Servers wird
 * eingesetzt – ausser eine neuere Aenderung derselben Task laeuft schon. Die Schnittstelle ist
 * nachgebildet; jede Anfrage wartet, bis der Test sie beantwortet.
 */

interface Pending {
  id: string;
  patch: TaskPatch;
  resolve: (task: Task) => void;
  reject: (error: unknown) => void;
}
const pending: Pending[] = [];

function makeTask(id: string, title: string): Task {
  return {
    id,
    owner: 'u1',
    title,
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    inbox_at: '2026-12-13 10:00:00.000Z',
    snooze_date: '',
    today_mark: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-13 10:00:00.000Z',
    updated: '2026-12-13 10:00:00.000Z',
  };
}

vi.mock('@/lib/tasks', () => ({
  worksetQueryKey: ['tasks', 'workset'],
  currentUserId: () => 'u1',
  pbBackend: {
    create: (data: { id: string; title: string }) => Promise.resolve(makeTask(data.id, data.title)),
    getOne: () => Promise.reject(new Error('nicht benutzt')),
    update: (id: string, patch: TaskPatch) =>
      new Promise<Task>((resolve, reject) => pending.push({ id, patch, resolve, reject })),
  },
}));

const { queryClient } = await import('./queryClient');
const { renameTask, runAction } = await import('./taskCommands');

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    owner: 'u1',
    title: id,
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    inbox_at: '2026-12-13 10:00:00.000Z',
    snooze_date: '',
    today_mark: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-13 10:00:00.000Z',
    updated: '2026-12-13 10:00:00.000Z',
    ...fields,
  };
}

const key = ['tasks', 'workset'];
const shown = (id: string) => queryClient.getQueryData<Task[]>(key)?.find((t) => t.id === id);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  pending.length = 0;
  queryClient.setQueryData<Task[]>(key, [task('A'), task('B')]);
});

describe('Antworten in falscher Reihenfolge', () => {
  it('Complete, dann gleich Reopen: die späte Antwort auf Complete macht A nicht wieder erledigt', async () => {
    const complete = runAction('A', 'complete');
    await settle();
    expect(shown('A')?.status).toBe('done');

    const reopen = runAction('A', 'reopen');
    await settle();
    expect(pending.map((p) => p.patch)).toEqual([{ status: 'done' }, { status: 'open' }]);

    // Der Server beantwortet Reopen zuerst, Complete erst danach.
    pending[1]?.resolve(task('A'));
    await reopen;
    pending[0]?.resolve(task('A', { status: 'done', completed_at: '2026-12-13 12:00:00.000Z' }));
    await complete;

    expect(shown('A')?.status).toBe('open');
  });

  it('scheitert Complete an A, wird nur A zurückgenommen; die Umbenennung von B bleibt', async () => {
    const complete = runAction('A', 'complete');
    await settle();
    const rename = renameTask('B', 'B neu');
    await settle();

    pending[1]?.resolve(task('B', { title: 'B neu' }));
    expect(await rename).toBe(true);
    pending[0]?.reject(new ClientResponseError({ status: 0, response: {} }));
    await complete;

    expect(shown('A')?.status).toBe('open');
    expect(shown('A')?.completed_at).toBe('');
    expect(shown('B')?.title).toBe('B neu');
  });

  it('eine gescheiterte Umbenennung meldet false und zeigt wieder den alten Titel', async () => {
    const rename = renameTask('A', 'A neu');
    await settle();
    expect(shown('A')?.title).toBe('A neu');

    pending[0]?.reject(new ClientResponseError({ status: 0, response: {} }));

    expect(await rename).toBe(false);
    expect(shown('A')?.title).toBe('A');
  });
});

describe('Erfassen während die Liste nachlädt', () => {
  it('eine später eintreffende alte Liste verdrängt die neue Task nicht', async () => {
    const { captureNewTask } = await import('./taskCommands');
    // Ein Nachladen läuft, dessen Antwort die neue Task noch nicht kennt und erst spät kommt.
    let answerStale: (tasks: Task[]) => void = () => undefined;
    const stale = new Promise<Task[]>((resolve) => (answerStale = resolve));
    let calls = 0;
    void queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => {
        calls += 1;
        return calls === 1 ? stale : Promise.resolve([task('A'), task('B'), task('N')]);
      },
      staleTime: 0,
    });
    await settle();

    const created = captureNewTask('N', 'N');
    await settle();
    // create läuft über pbBackend.create, hier: sofortige Antwort des Servers.
    await created;
    answerStale([task('A'), task('B')]);
    await settle();

    expect(shown('N')?.title).toBe('N');
  });
});
