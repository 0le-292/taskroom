import { QueryObserver } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TaskPatch } from '@/lib/taskActions';
import type { Task } from '@/lib/tasks';

import type { Toast } from './toast';

/**
 * Befehle gegen den Arbeitsbestand. Die nachgebildete Schnittstelle hält jede Anfrage offen,
 * bis der Test sie beantwortet.
 */

interface Pending {
  id: string;
  patch: TaskPatch;
  resolve: (task: Task) => void;
  reject: (error: unknown) => void;
}
const pending: Pending[] = [];
const getTask = vi.fn<(id: string) => Promise<Task>>();
const undoCompletion = vi.fn<(saved: Task) => Promise<{ task: Task; applied: boolean }>>();
const showToast = vi.fn<(toast: Omit<Toast, 'key'>) => number>();
const changeToast = vi.fn<(key: number, change: Partial<Toast>) => void>();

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
    note: '',
    due_date: '',
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-13 10:00:00.000Z',
    updated: '2026-12-13 10:00:00.000Z',
  };
}

vi.mock(import('@/lib/tasks'), async (importOriginal) => ({
  ...(await importOriginal()),
  currentUserId: () => 'u1',
  undoCompletion,
  pbBackend: {
    create: (data: { id: string; title: string }) => Promise.resolve(makeTask(data.id, data.title)),
    getOne: getTask,
    update: (id: string, patch: TaskPatch) =>
      new Promise<Task>((resolve, reject) => pending.push({ id, patch, resolve, reject })),
  },
}));

vi.mock(import('./toast'), async (importOriginal) => ({
  ...(await importOriginal()),
  showToast,
  changeToast,
}));

const { queryClient } = await import('./queryClient');
const { taskQuery } = await import('@/lib/tasks');
const { completeOpenTask, moveTask, renameTask, runAction, setTodayMark } =
  await import('./taskCommands');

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
    note: '',
    due_date: '',
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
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
  queryClient.clear();
  pending.length = 0;
  getTask.mockReset();
  getTask.mockRejectedValue(new Error('nicht benutzt'));
  undoCompletion.mockReset();
  showToast.mockReset().mockReturnValue(7);
  changeToast.mockReset();
  queryClient.setQueryData<Task[]>(key, [task('A'), task('B')]);
});

describe('Meldung mit dem nächsten Datum', () => {
  const repeating = { due_date: '2026-12-31', repeat: 'monthly', repeat_day: 31 } as const;

  it.each([
    ['next', undefined],
    ['', { nextDate: null }],
  ])('bleibt nur stehen, wenn der Server eine nächste angelegt hat (%s)', async (next, change) => {
    queryClient.setQueryData<Task[]>(key, [task('A', repeating)]);
    const complete = completeOpenTask('A', vi.fn());
    await settle();
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ nextDate: '2027-01-31' }));
    pending[0]?.resolve(task('A', { status: 'done', next_task: next }));
    await complete;
    if (change) expect(changeToast).toHaveBeenCalledExactlyOnceWith(7, change);
    else expect(changeToast).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});

describe('Titel in der Meldung (#138)', () => {
  it.each([
    ['complete', 'completed', { status: 'done' }],
    ['delete', 'deleted', { deleted_at: '2026-12-13 12:00:00.000Z' }],
  ] as const)('steht bei %s dabei', async (action, kind, fields) => {
    const running = runAction('A', action);
    await settle();
    pending[0]?.resolve(task('A', { title: 'Milch kaufen', ...fields }));
    await running;
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind, title: 'Milch kaufen' }),
    );
  });

  it.each([
    ['waiting', 'waiting'],
    ['tomorrow', 'snoozed'],
  ] as const)('steht bei Move dabei: %s', async (choice, availability) => {
    const running = moveTask('A', choice);
    await settle();
    pending[0]?.resolve(task('A', { title: 'Milch kaufen', availability }));
    await running;
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: availability, title: 'Milch kaufen' }),
    );
  });

  it('ist bei Complete in der geöffneten Task der gerade getippte, noch nicht gespeicherte', async () => {
    const rename = renameTask('A', 'A neu');
    await settle();
    const complete = completeOpenTask('A', vi.fn());
    await settle();
    pending[0]?.resolve(task('A', { title: 'A neu' }));
    await rename;
    await settle();
    pending[1]?.resolve(task('A', { title: 'A neu', status: 'done' }));
    await complete;
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'completed', title: 'A neu' }),
    );
  });

  it('fehlt auch dann nicht, wenn die Task nur einzeln geladen ist', async () => {
    queryClient.removeQueries({ queryKey: key });
    queryClient.setQueryData(taskQuery('C').queryKey, task('C', { title: 'Brot kaufen' }));
    const complete = completeOpenTask('C', vi.fn());
    await settle();
    pending[0]?.resolve(task('C', { title: 'Brot kaufen', status: 'done' }));
    await complete;
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'completed', title: 'Brot kaufen' }),
    );
  });
});

describe('Überlappende Änderungen', () => {
  it.each([true, false])(
    'shows Complete during a pending rename (rename succeeds: %s)',
    async (saved) => {
      const rename = renameTask('A', 'New title');
      await settle();
      const complete = completeOpenTask('A', vi.fn());
      await settle();
      expect(shown('A')?.status).toBe('done');
      expect(pending).toHaveLength(1);
      if (saved) pending[0]?.resolve(task('A', { title: 'New title' }));
      else pending[0]?.reject(new Error('Rename failed'));
      expect(await rename).toBe(saved);
      await settle();
      expect(pending[1]?.patch).toEqual({ status: 'done' });
      expect(shown('A')?.status).toBe('done');
      pending[1]?.reject(new Error('Complete failed'));
      expect(await complete).toBe(false);
      expect(shown('A')).toMatchObject({
        status: 'open',
        completed_at: '',
        title: saved ? 'New title' : 'A',
      });
    },
  );

  it('wartet bei Complete und Reopen derselben Task auf die erste Antwort', async () => {
    const complete = runAction('A', 'complete');
    await settle();
    expect(shown('A')?.status).toBe('done');

    const reopen = runAction('A', 'reopen');
    await settle();
    expect(pending.map((p) => p.patch)).toEqual([{ status: 'done' }]);

    pending[0]?.resolve(task('A', { status: 'done', completed_at: '2026-12-13 12:00:00.000Z' }));
    await complete;
    await settle();
    expect(pending[1]?.patch).toEqual({ status: 'open' });
    pending[1]?.resolve(task('A'));
    await reopen;

    expect(shown('A')?.status).toBe('open');
  });

  it('behält beim Today-Klick während des Umbenennens den neuen Titel und den Stern', async () => {
    const rename = renameTask('A', 'A neu');
    const mark = setTodayMark('A', true);
    await settle();
    expect(shown('A')?.title).toBe('A neu');
    expect(pending.map(({ patch }) => patch)).toEqual([{ title: 'A neu' }]);

    pending[0]?.resolve(task('A', { title: 'A neu' }));
    expect(await rename).toBe(true);
    await settle();
    expect(pending[1]?.patch).toEqual({ today_mark: 'today' });
    pending[1]?.resolve(task('A', { title: 'A neu', today_mark: '2026-12-13' }));
    await mark;

    expect(shown('A')).toMatchObject({ title: 'A neu', today_mark: '2026-12-13' });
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

describe('Undo nach Complete (Spec M9, Story 25)', () => {
  const done = task('A', {
    status: 'done',
    completed_at: '2026-12-13 12:00:00.000Z',
    next_task: 'N',
  });

  /** Hakt A ab und drückt Undo; die Antwort darauf gibt der Test. */
  async function completeAndUndo() {
    interface Result {
      task: Task;
      applied: boolean;
    }
    let resolve!: (result: Result) => void;
    let reject!: (error: unknown) => void;
    undoCompletion.mockReturnValue(
      new Promise<Result>((...callbacks) => ([resolve, reject] = callbacks)),
    );
    const complete = runAction('A', 'complete');
    await settle();
    pending[0]?.resolve(done);
    await complete;
    expect(shown('A')?.status).toBe('done');
    showToast.mock.lastCall?.[0].undo?.();
    await settle();
    return { resolve, reject };
  }

  it('zeigt die Task sofort wieder offen und sendet kein Reopen', async () => {
    const answer = await completeAndUndo();
    expect(shown('A')).toMatchObject({ status: 'open', completed_at: '' });
    expect(undoCompletion.mock.lastCall?.[0]).toEqual(done);
    expect(pending).toHaveLength(1);

    answer.resolve({ task: task('A', { repeat: 'monthly' }), applied: true });
    await settle();
    expect(shown('A')).toMatchObject({ status: 'open', repeat: 'monthly' });
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('zeigt sie wieder erledigt, wenn Undo nicht gespeichert wurde', async () => {
    const answer = await completeAndUndo();
    answer.reject(new ClientResponseError({ status: 0, response: {} }));
    await settle();
    expect(shown('A')).toMatchObject({ status: 'done', completed_at: done.completed_at });
    expect(showToast).toHaveBeenLastCalledWith({ kind: 'notSaved', title: done.title });
  });

  it('zeigt den Stand des Servers, wenn sich die Task inzwischen geändert hat', async () => {
    const answer = await completeAndUndo();
    const again = { ...done, completed_at: '2026-12-13 12:05:00.000Z' };
    answer.resolve({ task: again, applied: false });
    await settle();
    expect(shown('A')).toMatchObject({ status: 'done', completed_at: again.completed_at });
    expect(showToast).toHaveBeenLastCalledWith({ kind: 'undoCompleteUnavailable' });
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

describe('Freigewordene Task (Spec M5, Story 7)', () => {
  const later = '2026-12-13 12:00:00.000Z';
  const freed = task('Held', { project: 'P', inbox_at: later });
  let reads: ((tasks: Task[]) => void)[];
  let stop: () => void;

  /** Erledigt den Blocker; das Nachladen, das die freigewordene Task bringt, ist danach unterwegs. */
  async function completeBlocker(): Promise<void> {
    const complete = runAction('Blocker', 'complete');
    await settle();
    pending[0]?.resolve(task('Blocker', { project: 'P', status: 'done', completed_at: later }));
    await complete;
    await settle();
    expect(reads).toHaveLength(1);
  }

  beforeEach(() => {
    reads = [];
    queryClient.setQueryData<Task[]>(key, [
      task('Blocker', { project: 'P' }),
      task('Held', { project: 'P' }),
      task('A'),
    ]);
    stop = new QueryObserver<Task[]>(queryClient, {
      queryKey: key,
      queryFn: () => new Promise((resolve) => reads.push(resolve)),
      staleTime: Infinity,
    }).subscribe(() => undefined);
    return () => stop();
  });

  it.each([
    ['ein Stern', () => setTodayMark('A', true), { today_mark: '2026-12-13' }],
    [
      'Complete ohne Project',
      () => runAction('A', 'complete'),
      { status: 'done', completed_at: later },
    ],
  ] as const)('%s bricht das Nachladen nicht ersatzlos ab', async (_, act, fields) => {
    await completeBlocker();
    const second = act();
    await settle();
    pending[1]?.resolve(task('A', fields));
    await second;
    await settle();

    expect(reads).toHaveLength(2);
    reads[1]?.([freed, task('A', fields)]);
    await settle();
    expect(shown('Held')?.inbox_at).toBe(later);
    expect(shown('A')).toMatchObject(fields);
  });

  it('lädt auch nach einer gescheiterten zweiten Änderung nach', async () => {
    await completeBlocker();
    const rename = renameTask('A', 'A neu');
    await settle();
    pending[1]?.reject(new ClientResponseError({ status: 400, response: {} }));
    expect(await rename).toBe(false);
    await settle();

    expect(reads).toHaveLength(2);
    reads[1]?.([freed, task('A')]);
    await settle();
    expect(shown('Held')?.inbox_at).toBe(later);
  });

  it('lädt erst nach, wenn keine Änderung mehr unterwegs ist', async () => {
    const rename = renameTask('A', 'A neu');
    const complete = runAction('Blocker', 'complete');
    await settle();
    pending[1]?.resolve(task('Blocker', { project: 'P', status: 'done', completed_at: later }));
    await complete;
    await settle();
    // Der Server kennt den neuen Titel vielleicht noch nicht; eine Liste von jetzt nähme ihn zurück.
    expect(reads).toHaveLength(0);
    expect(shown('A')?.title).toBe('A neu');

    pending[0]?.resolve(task('A', { title: 'A neu' }));
    await rename;
    await settle();
    expect(reads).toHaveLength(1);
  });
});

it('verschiebt eine einzeln geladene Task auch ohne Eintrag im Workset', async () => {
  queryClient.removeQueries({ queryKey: key });
  getTask.mockResolvedValueOnce(task('C'));
  const moved = moveTask('C', 'waiting');
  await settle();
  expect(getTask.mock.calls.map(([id]) => id)).toEqual(['C']);
  expect(pending[0]).toMatchObject({ id: 'C', patch: { availability: 'waiting' } });
  pending[0]?.resolve(task('C', { availability: 'waiting' }));
  expect(await moved).toBe(true);
  expect(queryClient.getQueryData(taskQuery('C').queryKey)?.availability).toBe('waiting');
  expect(queryClient.getQueryData(key)).toBeUndefined();
});
