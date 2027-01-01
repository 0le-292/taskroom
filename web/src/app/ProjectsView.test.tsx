import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { NewTask, TaskBackend, TaskPatch } from '@/lib/taskActions';
import type { Project, Task } from '@/lib/tasks';

/**
 * Add task und Done in der Project view (Spec M5, Stories 14 und 20) gegen einen nachgebildeten
 * Server. Er antwortet wie PocketBase: doppelte ID → 400 mit `data.id`, kein Netz → Status 0.
 */
const params = vi.hoisted(() => ({ projectId: 'p1' }));
const showToast = vi.hoisted(() => vi.fn<(toast: { kind: string }) => void>());
const server = vi.hoisted(() => ({
  tasks: new Map<string, Task>(),
  /** Wie die nächsten Anfragen zum Anlegen ausgehen; danach antwortet der Server normal. */
  creates: [] as ('hold' | 'holdThenFail' | 'loseReply' | 'offline')[],
  /** Beantwortet die mit `hold…` offen gehaltenen Anfragen. */
  release: [] as (() => void)[],
  doneFails: false,
  /** Hält das Laden von Done auf, bis der Test es freigibt. */
  doneWaits: undefined as Promise<void> | undefined,
}));

function makeTask(fields: Partial<Task> & Pick<Task, 'id' | 'title'>): Task {
  return {
    owner: 'u1',
    status: 'open',
    availability: 'available',
    area: '',
    project: 'p1',
    inbox_at: '2026-12-24 10:00:00.000Z',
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
    created: '2026-12-24 10:00:00.000Z',
    updated: '2026-12-24 10:00:00.000Z',
    ...fields,
  };
}

const noNetwork = () => new ClientResponseError({ status: 0, response: {} });

const backend: TaskBackend = {
  async create(data: NewTask) {
    const outcome = server.creates.shift();
    if (outcome === 'offline') throw noNetwork();
    if (outcome?.startsWith('hold')) {
      await new Promise<void>((resolve) => server.release.push(resolve));
    }
    if (outcome === 'holdThenFail') throw noNetwork();
    if (server.tasks.has(data.id)) {
      throw new ClientResponseError({
        status: 400,
        response: { data: { id: { code: 'validation_pk_invalid' } } },
      });
    }
    const task = makeTask(data);
    server.tasks.set(data.id, task);
    if (outcome === 'loseReply') throw noNetwork();
    return task;
  },
  getOne(id: string) {
    const task = server.tasks.get(id);
    return task
      ? Promise.resolve(task)
      : Promise.reject(new ClientResponseError({ status: 404, response: {} }));
  },
  update(id: string, patch: TaskPatch) {
    const task = { ...server.tasks.get(id), ...patch } as Task;
    server.tasks.set(id, task);
    return Promise.resolve(task);
  },
};

vi.mock('./toast', () => ({ showToast }));
vi.mock('@/components/phoneLayout', () => ({ usePhoneLayout: () => false }));
vi.mock('./useBoardUpdates', () => ({ useBoardUpdates: () => undefined }));
vi.mock(import('@/lib/matrixRecords'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    matrixDataQuery: {
      ...original.matrixDataQuery,
      queryFn: () => Promise.resolve({ matrices: [], cards: [] }),
    },
  };
});
vi.mock(import('@/lib/timelineRecords'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    timelineDataQuery: {
      ...original.timelineDataQuery,
      queryFn: () => Promise.resolve({ timelines: [], periods: [] }),
    },
  };
});
vi.mock(import('@/lib/boardRecords'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    boardDataQuery: {
      ...original.boardDataQuery,
      queryFn: () => Promise.resolve({ boards: [], columns: [], cards: [] }),
    },
  };
});
vi.mock('./TaskRow', () => ({ TaskRow: ({ task }: { task: Task }) => <li>{task.title}</li> }));
vi.mock(import('@tanstack/react-router'), async (importOriginal) => ({
  ...(await importOriginal()),
  useParams: (() => params) as never,
  Link: (({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>) as never,
}));
vi.mock(import('@/lib/tasks'), async (importOriginal) => {
  const original = await importOriginal();
  const projects = ['p1', 'p2'].map(
    (id) => ({ id, name: id, area: 'personal', color: 'blue' }) as unknown as Project,
  );
  const inState = (status: Task['status']) =>
    [...server.tasks.values()].filter((task) => task.status === status);
  return {
    ...original,
    currentUserId: () => 'u1',
    pbBackend: backend,
    projectsQuery: { ...original.projectsQuery, queryFn: () => Promise.resolve(projects) },
    projectProgressQuery: {
      ...original.projectProgressQuery,
      queryFn: () => Promise.resolve([]),
    },
    worksetQuery: {
      ...original.worksetQuery,
      queryFn: () => Promise.resolve(inState('open')),
    },
    allDoneQuery: {
      ...original.allDoneQuery,
      retry: false,
      queryFn: async () => {
        await server.doneWaits;
        if (server.doneFails) throw noNetwork();
        return inState('done');
      },
    },
  };
});

const { queryClient } = await import('./queryClient');
const { worksetQuery } = await import('@/lib/tasks');
const { BlockerContext } = await import('./blockerContext');
const { ProjectView } = await import('./ProjectsView');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function Loaded({ children }: { children: React.ReactNode }): React.JSX.Element {
  const workset = useQuery(worksetQuery);
  const pairs = useQuery({ queryKey: ['blockers'], queryFn: () => Promise.resolve([]) });
  return <BlockerContext value={{ workset, pairs }}>{children}</BlockerContext>;
}

/** Lässt Antworten und gebündelte Meldungen des Zwischenspeichers durch. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

async function open(projectId: string | null): Promise<void> {
  if (projectId) params.projectId = projectId;
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Loaded>{projectId ? <ProjectView /> : null}</Loaded>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

const field = () =>
  container.querySelector<HTMLInputElement>(`input[aria-label="${t.projects.addTask}"]`)!;
const error = () => container.querySelector('[role="alert"]')?.textContent;
const doneGroup = () =>
  container.querySelector<HTMLElement>(`section[aria-label="${t.doneList.title}"]`);
const saved = () => [...server.tasks.values()].map(({ title }) => title);

/** Schreibt wie an der Tastatur: hängt an, was im Feld steht. */
function type(text: string): void {
  replace(field().value + text);
}

function replace(text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field(), text);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function enter(): Promise<void> {
  act(() => field().form?.requestSubmit());
  await settle();
}

beforeEach(() => {
  queryClient.clear();
  showToast.mockReset();
  server.tasks.clear();
  server.creates = [];
  server.release = [];
  server.doneFails = false;
  server.doneWaits = undefined;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  document.body.innerHTML = '';
});

describe('Add task', () => {
  it('legt schnell hintereinander getippte Tasks einzeln und der Reihe nach an', async () => {
    await open('p1');
    server.creates = ['hold'];
    type('Measure');
    await enter();
    expect(field().value).toBe('');
    type('Paint');
    await enter();
    expect(field().value).toBe('');
    server.release[0]?.();
    await settle();
    expect(saved()).toEqual(['Measure', 'Paint']);
    expect([...server.tasks.values()].every(({ project }) => project === 'p1')).toBe(true);
  });

  it('erneutes Absenden nach verlorener Antwort legt keine zweite Task an', async () => {
    await open('p1');
    server.creates = ['loseReply'];
    type('Measure');
    await enter();
    expect(field().value).toBe('Measure');
    expect(error()).toBe(t.toast.notSaved);
    await enter();
    expect(field().value).toBe('');
    expect(error()).toBeUndefined();
    expect(saved()).toEqual(['Measure']);
  });

  it('überschreibt nach geleertem Feld nicht die schon angekommene Task', async () => {
    await open('p1');
    server.creates = ['loseReply'];
    type('Measure');
    await enter();
    replace('');
    type('Paint');
    await enter();
    expect(saved()).toEqual(['Measure', 'Paint']);
  });

  it('zeigt die doch angekommene Task; markierter und überschriebener Text ist eine neue', async () => {
    await open('p1');
    server.creates = ['loseReply'];
    type('Measure');
    await enter();
    expect(container.querySelector('.project-task-list')?.textContent).toBe('Measure');
    replace('Paint');
    await enter();
    expect(saved()).toEqual(['Measure', 'Paint']);
  });

  it('behält den Text beim Wechseln, je Project', async () => {
    await open('p1');
    server.creates = ['offline'];
    type('Measure');
    await enter();
    await open('p2');
    expect(field().value).toBe('');
    await open(null);
    await open('p1');
    expect(field().value).toBe('Measure');
    expect(error()).toBe(t.toast.notSaved);
  });

  it('meldet es per Toast, wenn das Speichern erst nach dem Verlassen scheitert', async () => {
    await open('p1');
    server.creates = ['holdThenFail'];
    type('Measure');
    await enter();
    await open(null);
    server.release[0]?.();
    await settle();
    expect(showToast).toHaveBeenCalledExactlyOnceWith({ kind: 'notSaved' });
    await open('p1');
    expect(field().value).toBe('Measure');
  });

  it('gibt nach 15 Sekunden ohne Antwort den Text zurück', async () => {
    await open('p1');
    server.creates = ['hold'];
    vi.useFakeTimers();
    type('Measure');
    act(() => field().form?.requestSubmit());
    await act(() => vi.advanceTimersByTimeAsync(16_000));
    expect(field().value).toBe('Measure');
    expect(error()).toBe(t.toast.notSaved);
  });
});

describe('Done', () => {
  it('erscheint erst, wenn im Project etwas erledigt ist', async () => {
    server.tasks.set('x', makeTask({ id: 'x', title: 'x', project: 'p2', status: 'done' }));
    await open('p1');
    expect(doneGroup()).toBeNull();
    await open('p2');
    expect(doneGroup()?.textContent).toBe('Done1');
  });

  it('bleibt bei einem Ladefehler mit Try again stehen', async () => {
    server.doneFails = true;
    await open('p1');
    act(() => doneGroup()?.querySelector('button')?.click());
    expect(doneGroup()?.textContent).toContain(t.projects.doneLoadFailed);
    server.doneFails = false;
    server.tasks.set('x', makeTask({ id: 'x', title: 'Sketch', status: 'done' }));
    let answer = (): void => undefined;
    server.doneWaits = new Promise((resolve) => (answer = resolve));
    act(() => [...(doneGroup()?.querySelectorAll('button') ?? [])].at(-1)?.click());
    await settle();
    // Still there and still open while it loads again.
    expect(doneGroup()?.textContent).toContain(t.inbox.loading);
    answer();
    await settle();
    expect(doneGroup()?.textContent).toContain('Sketch');
  });
});
