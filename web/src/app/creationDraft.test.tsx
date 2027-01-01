import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { Board } from '@/lib/boards';
import { pb } from '@/lib/pb';
import { projectsQuery, worksetQuery, type Project, type Task } from '@/lib/tasks';
import type { Timeline } from '@/lib/timeline';

import type { BoardEdit } from './BoardDialog';
import { returnToApp } from './iphoneApp';
import { queryClient } from './queryClient';

/**
 * Fenster zum Anlegen (#147): Was man angefangen hat, steht nach Esc, Tippen daneben und Wegwischen beim nächsten
 * Öffnen wieder da. Nur Cancel und erfolgreiches Speichern leeren es. Ein zweiter Versuch legt nie etwas doppelt an.
 * Seit #143 gehören New timeline und New task in der Timeline dazu. Das Wegwischen selbst und den echten Server prüft `tests/creation-drafts.spec.ts`.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal('__COMMON_SYMBOLS__', [
  { key: 'lucide:folder', title: 'Folder', keywords: '', drawing: [['path', { d: 'M0 0' }]] },
  { key: 'lucide:package', title: 'Package', keywords: '', drawing: [['path', { d: 'M0 0' }]] },
]);

// The Undo offered after saving a task holds up a new version for a while, as it should. Here it would hide the drafts.
vi.mock(import('./toast'), async (load) => ({ ...(await load()), showToast: () => 0 }));

const { BoardDialog } = await import('./BoardDialog');
const { PlanDialog } = await import('./PlanDialog');
const { ProjectDialog } = await import('./ProjectActions');
const { TepDialog } = await import('./TepsView');

// --- A server that stores what arrives, even when its answer gets lost -------

type Stored = { id: string; name?: string; title?: string } & Record<string, unknown>;
let stored: Record<string, Stored[]>;
let answersGetLost: boolean;
/** Set: answers wait for it. */
let held: Promise<void> | undefined;

function respond(method: string, path: string, body: Stored): Response {
  const tool = /^\/api\/taskroom\/(boards|matrices|timelines)$/.exec(path)?.[1];
  if (tool) {
    // These two give back what the first attempt has stored (server/boards.go, server/project_tools.go).
    const tools = (stored[tool] ??= []);
    let saved = tools.find(({ id }) => id === body.id);
    if (!saved) tools.push((saved = body));
    return Response.json({ matrix: saved, timeline: saved, board: saved, columns: [] });
  }
  if (path === '/api/taskroom/timelines/tl/tasks') {
    const tasks = (stored.tasks ??= []);
    let saved = tasks.find(({ id }) => id === body.id);
    if (!saved) tasks.push((saved = body));
    return Response.json({ task: saved, period: { ...saved, task: saved.id } });
  }
  const [, collection = '', id] = /^\/api\/collections\/(\w+)\/records\/?(\w+)?/.exec(path) ?? [];
  const records = (stored[collection] ??= []);
  const found = records.find((record) => record.id === (id ?? body.id));
  if (method === 'POST') {
    if (found) return Response.json({ status: 400, data: {} }, { status: 400 });
    records.push(body);
    return Response.json(body);
  }
  if (!id) return Response.json({ page: 1, perPage: 500, totalItems: 0, items: records });
  if (!found) return Response.json({ status: 404, data: {} }, { status: 404 });
  if (method === 'DELETE') {
    records.splice(records.indexOf(found), 1);
    return new Response(null, { status: 204 });
  }
  return Response.json(Object.assign(found, body));
}

const NEWER_VERSION = '<script type="module" src="/assets/index-newer.js"></script>';

const server = async (
  url: string,
  { method = 'GET', body }: RequestInit = {},
): Promise<Response> => {
  const { pathname } = new URL(url, 'http://localhost');
  if (pathname === '/') return new Response(NEWER_VERSION);
  if (!pathname.startsWith('/api/')) throw new TypeError('offline');
  const answer = respond(
    method,
    pathname,
    (typeof body === 'string' ? JSON.parse(body) : {}) as Stored,
  );
  await held;
  if (answersGetLost) throw new TypeError('offline');
  return answer;
};

// --- The windows -------------------------------------------------------------

interface Kind {
  window: (close: () => void) => React.JSX.Element;
  collection: string;
  /** What has to be chosen besides the name. */
  choose?: () => void;
}

const board = (id: string): Board => ({
  ...{ id, owner: 'u1', project: 'p1', name: `Board ${id}`, created: '', updated: '' },
});
const boardWindow = (edit: BoardEdit) => (close: () => void) => (
  <BoardDialog edit={edit} onClose={close} onSaved={close} />
);

const kinds: Record<string, Kind> = {
  [t.teps.create]: {
    window: (close) => <TepDialog change={{ type: 'create' }} close={close} />,
    collection: 'teps',
  },
  [t.projects.create]: {
    window: (close) => <ProjectDialog change={{ type: 'create' }} onClose={close} />,
    collection: 'projects',
    choose: () => radio(t.areaFilter.options.personal).click(),
  },
  [t.boards.newBoard]: {
    window: boardWindow({ type: 'newBoard', project: 'A' }),
    collection: 'boards',
  },
  [t.boards.tools.matrix.create]: {
    window: boardWindow({ type: 'newTool', kind: 'matrix', project: 'A' }),
    collection: 'matrices',
  },
  [t.boards.tools.timeline.create]: {
    window: boardWindow({ type: 'newTool', kind: 'timeline', project: 'A' }),
    collection: 'timelines',
  },
  [t.timeline.newTask]: {
    window: (close) => (
      <PlanDialog
        timeline={{ id: 'tl', project: 'A' } as Timeline}
        days={{ starts_on: '2027-01-04', ends_on: '2027-01-05' }}
        onClose={close}
      />
    ),
    collection: 'tasks',
  },
  [t.boards.newColumn]: {
    window: boardWindow({ type: 'newColumn', board: board('A') }),
    collection: 'columns',
  },
};

let root: Root;
let host: HTMLElement;

const perform = (action: () => void) =>
  act(async () => {
    action();
    for (let turn = 0; turn < 8; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  });
const close = () => root.render(null);
const open = ({ window }: Pick<Kind, 'window'>) =>
  perform(() =>
    root.render(<QueryClientProvider client={queryClient}>{window(close)}</QueryClientProvider>),
  );
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const field = () => dialog()!.querySelector<HTMLInputElement>('input.input')!;
const button = (label: string) =>
  [...dialog()!.querySelectorAll('button')].find(({ textContent }) => textContent === label)!;
const type = (text: string) =>
  perform(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
const press = (label: string) => perform(() => button(label).click());
const radio = (label: string) =>
  [...dialog()!.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
    (input) => (input.ariaLabel ?? input.parentElement!.textContent) === label,
  )!;
const save = async ({ choose }: Pick<Kind, 'choose'> = {}) => {
  if (choose) await perform(choose);
  await perform(() =>
    field().form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
};
const escape = () =>
  perform(() =>
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  );
const tapBeside = () =>
  perform(() =>
    dialog()!.parentElement!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
  );
/** Saves, and goes back to another view before the answer is there. Returns what ends the waiting. */
async function leaveWhileSaving(kind: Kind) {
  let release: () => void = () => undefined;
  held = new Promise((resolve) => (release = resolve));
  await save(kind);
  await perform(close);
  held = undefined;
  return async (outcome: 'fails' | 'succeeds') => {
    answersGetLost = outcome === 'fails';
    await perform(release);
    answersGetLost = false;
  };
}
const names = ({ collection }: Kind) => stored[collection]?.map(({ name, title }) => name ?? title);
async function loadsNewVersion(): Promise<boolean> {
  const reload = vi.fn();
  await returnToApp({ reload, refresh: () => undefined });
  document.body.removeAttribute('inert');
  return reload.mock.calls.length > 0;
}
const notSaved = () => dialog()!.querySelector('[role="alert"]')?.textContent;

beforeEach(() => {
  stored = {};
  answersGetLost = false;
  held = undefined;
  vi.stubGlobal('fetch', vi.fn(server));
  const payload = btoa(JSON.stringify({ exp: Date.now() / 1000 + 86_400 }));
  pb.authStore.save(`x.${payload}.x`, { id: 'u1', collectionId: 'users', collectionName: 'users' });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await perform(() => root.unmount());
  host.remove();
  queryClient.clear();
});

describe.each(Object.entries(kinds))('%s', (_, kind) => {
  it.each([
    ['Esc', escape],
    ['Tippen daneben', tapBeside],
  ])('steht nach %s beim nächsten Öffnen wieder da', async (_, leave) => {
    await open(kind);
    await type('Garten');
    await leave();
    expect(dialog()).toBeNull();
    await open(kind);
    expect(field().value).toBe('Garten');
    // Only started, nothing has failed.
    expect(notSaved()).toBeUndefined();
    await type('Garten 2027');
    await leave();
    await open(kind);
    expect(field().value).toBe('Garten 2027');
    expect(stored).toEqual({});
  });

  it('ist nach Cancel wieder frisch', async () => {
    await open(kind);
    const fresh = field().value;
    await type('Garten');
    await escape();
    await open(kind);
    await press(t.projects.cancel);
    expect(dialog()).toBeNull();
    await open(kind);
    expect(field().value).toBe(fresh);
  });

  it('ist nach dem Speichern wieder frisch, und der nächste Eintrag wird ein eigener', async () => {
    await open(kind);
    const fresh = field().value;
    for (const name of ['Garten', 'Keller']) {
      await type(name);
      await escape();
      await open(kind);
      await save(kind);
      expect(dialog()).toBeNull();
      await open(kind);
      expect(field().value).toBe(fresh);
    }
    expect(names(kind)).toEqual(['Garten', 'Keller']);
  });

  it('ohne Antwort gespeichert, geschlossen und noch einmal gespeichert: genau ein Eintrag', async () => {
    await open(kind);
    await type('Garten');
    answersGetLost = true;
    await save(kind);
    await escape();
    expect(names(kind)).toEqual(['Garten']);

    answersGetLost = false;
    await open(kind);
    expect(field().value).toBe('Garten');
    expect(notSaved()).toBe(t.toast.notSaved);
    await save(kind);
    expect(dialog()).toBeNull();
    expect(names(kind)).toEqual(['Garten']);
  });

  it('nach einem solchen Versuch geändert: Der Eintrag heißt danach wie zuletzt getippt', async () => {
    await open(kind);
    await type('Gaten');
    answersGetLost = true;
    await save(kind);
    await escape();
    answersGetLost = false;
    await open(kind);
    await type('Garten');
    await escape();
    await open(kind);
    await save(kind);
    expect(names(kind)).toEqual(['Garten']);
  });

  it('nach einem solchen Versuch geleert: Der nächste Name überschreibt den gespeicherten nicht', async () => {
    await open(kind);
    await type('Garten');
    answersGetLost = true;
    await save(kind);
    answersGetLost = false;
    await type('');
    expect(notSaved()).toBeUndefined();
    await type('Keller');
    await save(kind);
    expect(dialog()).toBeNull();
    expect(names(kind)).toEqual(['Garten', 'Keller']);
  });

  describe('beim Speichern mit Zurück weggegangen, die Antwort kommt später', () => {
    it.each(['fails', 'succeeds'] as const)('verworfen bleibt verworfen: %s', async (outcome) => {
      await open(kind);
      const fresh = field().value;
      await type('Garten');
      const answer = await leaveWhileSaving(kind);
      await open(kind);
      await press(t.projects.cancel);
      await answer(outcome);
      expect(await loadsNewVersion()).toBe(true);
      await open(kind);
      expect(field().value).toBe(fresh);
    });

    it.each(['fails', 'succeeds'] as const)('inzwischen Geändertes bleibt: %s', async (outcome) => {
      await open(kind);
      await type('Garten');
      const answer = await leaveWhileSaving(kind);
      await open(kind);
      await type('Garten neu');
      await escape();
      await answer(outcome);
      await open(kind);
      expect(field().value).toBe('Garten neu');
      await save(kind);
      expect(names(kind)).toEqual(['Garten neu']);
    });

    it.each(['fails', 'succeeds'] as const)('ein neuer Entwurf bleibt: %s', async (outcome) => {
      await open(kind);
      await type('Garten');
      const answer = await leaveWhileSaving(kind);
      await open(kind);
      await press(t.projects.cancel);
      await open(kind);
      await type('Keller');
      await escape();
      await answer(outcome);
      await open(kind);
      expect(field().value).toBe('Keller');
      await save(kind);
      expect(names(kind)).toEqual(['Garten', 'Keller']);
    });

    it('gescheitert: Der Entwurf sagt es beim nächsten Öffnen', async () => {
      await open(kind);
      await type('Garten');
      await (
        await leaveWhileSaving(kind)
      )('fails');
      await open(kind);
      expect(field().value).toBe('Garten');
      expect(notSaved()).toBe(t.toast.notSaved);
    });
  });

  it('ein Entwurf verschiebt eine neue Fassung der App, bis er verworfen ist', async () => {
    await open(kind);
    await type('Garten');
    await escape();
    expect(await loadsNewVersion()).toBe(false);
    await open(kind);
    await press(t.projects.cancel);
    expect(await loadsNewVersion()).toBe(true);
  });

  it('ohne eigenen Namen bleibt nichts zurück und hält auch nichts auf', async () => {
    await open(kind);
    const fresh = field().value;
    await type('Garten');
    await escape();
    await open(kind);
    await type(' ');
    await escape();
    expect(await loadsNewVersion()).toBe(true);
    await open(kind);
    expect(field().value).toBe(fresh);
  });
});

// createProject sends the whole window again instead.
it.each(Object.entries(kinds).filter(([name]) => name !== t.projects.create))(
  '%s: Ein unveränderter zweiter Versuch nimmt die Umbenennung von einem anderen Gerät nicht zurück',
  async (_, kind) => {
    await open(kind);
    await type('Garten');
    answersGetLost = true;
    await save(kind);
    await escape();
    Object.assign(stored[kind.collection]![0]!, { name: 'Balkon', title: 'Balkon' });
    answersGetLost = false;
    await open(kind);
    await save(kind);
    expect(names(kind)).toEqual(['Balkon']);
  },
);

it('New TEP behält auch die Wochentage', async () => {
  const kind = kinds[t.teps.create]!;
  const { mon, wed } = t.teps.weekdays;
  const pressed = () =>
    [...dialog()!.querySelectorAll('[aria-pressed="true"]')].map((day) => day.textContent);
  await open(kind);
  await type('Lesen');
  await press(mon);
  await press(wed);
  await escape();
  await open(kind);
  expect(pressed()).toEqual([mon, wed]);
});

describe('New task in der Timeline, die Antwort ging verloren und die Task steht inzwischen da', () => {
  const kind = kinds[t.timeline.newTask]!;

  beforeEach(async () => {
    await open(kind);
    await type('Garten');
    answersGetLost = true;
    await save();
    answersGetLost = false;
  });
  const arrive = () =>
    queryClient.setQueryData(
      worksetQuery.queryKey,
      stored.tasks!.map((task) => task as unknown as Task),
    );

  it('ist das Fenster beim nächsten Öffnen leer, und die nächste wird eine eigene', async () => {
    await escape();
    arrive();
    await open(kind);
    expect(field().value).toBe('');
    expect(notSaved()).toBeUndefined();
    expect(await loadsNewVersion()).toBe(true);
    await type('Keller');
    await save();
    expect(names(kind)).toEqual(['Garten', 'Keller']);
  });

  it('bleibt ein seitdem geänderter Titel stehen, auch er wird eine eigene', async () => {
    await type('Keller');
    await escape();
    arrive();
    await open(kind);
    expect(field().value).toBe('Keller');
    await escape();
    await open(kind);
    expect(field().value).toBe('Keller');
    await save();
    expect(names(kind)).toEqual(['Garten', 'Keller']);
  });

  it('korrigiert das offene Fenster weiter dieselbe', async () => {
    arrive();
    await type('Gärten');
    await save();
    expect(names(kind)).toEqual(['Gärten']);
  });
});

describe('New project', () => {
  const kind = kinds[t.projects.create]!;
  const { personal, work } = t.areaFilter.options;
  const { green, rose } = t.projects.colors;
  const progress = () => dialog()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const symbol = () => dialog()!.querySelector('.symbol-results [aria-pressed="true"]')?.ariaLabel;

  it('behält auch Area, Farbe, Symbol und Fortschrittsbalken', async () => {
    await open(kind);
    await type('Garten');
    await perform(() => radio(personal).click());
    await perform(() => radio(rose).click());
    await perform(() =>
      dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Package"]')!.click(),
    );
    await perform(() => progress().click());
    await escape();
    await open(kind);
    expect(radio(personal).checked).toBe(true);
    expect(radio(rose).checked).toBe(true);
    expect(symbol()).toBe('Package');
    expect(progress().checked).toBe(false);
  });

  it('eine Auswahl ohne Namen ist noch kein Entwurf', async () => {
    await open(kind);
    await perform(() => radio(personal).click());
    await perform(() => radio(rose).click());
    await escape();
    expect(await loadsNewVersion()).toBe(true);
    await open(kind);
    expect(radio(personal).checked).toBe(false);
    expect(radio(rose).checked).toBe(false);
  });

  it('behält die vorgeschlagene Farbe, auch wenn inzwischen ein Project dazukam', async () => {
    await open(kind);
    await type('Garten');
    const shown = () => field().form!.dataset.projectColor;
    const proposed = shown();
    await escape();
    queryClient.setQueryData(projectsQuery.queryKey, [
      { id: 'p1', color: proposed, created: '2027' } as Project,
    ]);
    await open(kind);
    expect(shown()).toBe(proposed);
  });

  it('wurde es schon in einer anderen Area angelegt, steht nach dem Schließen diese da', async () => {
    await open(kind);
    await type('Garten');
    answersGetLost = true;
    await save(kind);
    answersGetLost = false;
    await perform(() => radio(work).click());
    await save();
    expect(notSaved()).toBe(t.projects.alreadyCreated(personal));
    await escape();
    await open(kind);
    expect(notSaved()).toBe(t.projects.alreadyCreated(personal));
    expect(radio(personal).checked).toBe(true);
    await save();
    expect(dialog()).toBeNull();
    expect(names(kind)).toEqual(['Garten']);
  });

  it('Edit project verwirft beim Schließen wie bisher', async () => {
    const project = { id: 'p1', owner: 'u1', name: 'Umzug', area: 'personal', color: 'green' };
    const edit = {
      window: (close: () => void) => (
        <ProjectDialog
          change={{
            type: 'edit',
            project: {
              ...project,
              symbol: '',
              hide_progress: false,
              created: '',
              updated: '',
            } as Project,
          }}
          onClose={close}
        />
      ),
    };
    await open(edit);
    await type('Umzug 2027');
    await escape();
    expect(await loadsNewVersion()).toBe(true);
    await open(edit);
    expect(field().value).toBe('Umzug');
    expect(radio(green).checked).toBe(true);
    await escape();
    await open(kind);
    expect(field().value).toBe('');
  });
});

it.each([
  [
    t.boards.newBoard,
    { type: 'newBoard', project: 'A' },
    { type: 'newBoard', project: 'B' },
    { type: 'newTool', kind: 'matrix', project: 'A' },
  ],
  [
    t.boards.tools.matrix.create,
    { type: 'newTool', kind: 'matrix', project: 'A' },
    { type: 'newTool', kind: 'matrix', project: 'B' },
    { type: 'newBoard', project: 'A' },
  ],
  [
    t.boards.tools.timeline.create,
    { type: 'newTool', kind: 'timeline', project: 'A' },
    { type: 'newTool', kind: 'timeline', project: 'B' },
    { type: 'newTool', kind: 'matrix', project: 'A' },
  ],
  [
    t.boards.newColumn,
    { type: 'newColumn', board: board('A') },
    { type: 'newColumn', board: board('B') },
    { type: 'newBoard', project: 'A' },
  ],
] satisfies [string, BoardEdit, BoardEdit, BoardEdit][])(
  '%s: Der Entwurf taucht nur dort wieder auf, wo er angefangen wurde',
  async (_, here, elsewhere, otherTool) => {
    await open({ window: boardWindow(here) });
    await type('Umzug');
    await escape();
    for (const edit of [elsewhere, otherTool]) {
      await open({ window: boardWindow(edit) });
      expect(field().value).not.toBe('Umzug');
      await escape();
    }
    await open({ window: boardWindow(here) });
    expect(field().value).toBe('Umzug');
  },
);

describe('New matrix mit dem vorgeschlagenen Namen', () => {
  const kind = kinds[t.boards.tools.matrix.create]!;

  it('ist unverändert noch kein Entwurf', async () => {
    await open(kind);
    await type('Umzug');
    await type(t.boards.tools.matrix.name);
    await escape();
    expect(await loadsNewVersion()).toBe(true);
  });

  it('ist zum Überschreiben markiert, ein eigener Name beim nächsten Öffnen nicht', async () => {
    const marked = () => field().value.slice(field().selectionStart!, field().selectionEnd!);
    await open(kind);
    expect(marked()).toBe(t.boards.tools.matrix.name);
    await type('Umzug');
    await escape();
    await open(kind);
    expect(marked()).toBe('');
  });

  it('bleibt nach einem Versuch ohne Antwort stehen: genau eine Matrix', async () => {
    await open(kind);
    answersGetLost = true;
    await save();
    await escape();
    answersGetLost = false;
    await open(kind);
    expect(notSaved()).toBe(t.toast.notSaved);
    await save();
    expect(names(kind)).toEqual([t.boards.tools.matrix.name]);
  });

  it('entsteht auch dann nur einmal, wenn man beim Speichern mit Zurück weggeht', async () => {
    await open(kind);
    const answer = await leaveWhileSaving(kind);
    await open(kind);
    await save();
    await answer('succeeds');
    expect(names(kind)).toEqual([t.boards.tools.matrix.name]);
  });
});

describe('ein Entwurf an einem gelöschten Ort hält keine neue Fassung mehr auf', () => {
  const begin = async (edit: BoardEdit) => {
    await open({ window: boardWindow(edit) });
    await type('Umzug');
    await escape();
  };
  const remove = async (element: Kind['window']) => {
    await open({ window: element });
    await perform(() =>
      dialog()!
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
    expect(dialog()).toBeNull();
  };

  it('Board', async () => {
    stored = { boards: [{ id: 'A' }] };
    await begin({ type: 'newColumn', board: board('A') });
    await remove(boardWindow({ type: 'deleteBoard', board: board('A') }));
    expect(await loadsNewVersion()).toBe(true);
  });

  it('Project, auch der für eine Column auf einem seiner Boards', async () => {
    stored = { projects: [{ id: 'p1' }] };
    await begin({ type: 'newColumn', board: board('A') });
    await begin({ type: 'newTool', kind: 'matrix', project: 'p1' });
    await begin({ type: 'newBoard', project: 'p2' });
    const project = { id: 'p1', name: 'Umzug', symbol: '' } as Project;
    await remove((close) => <ProjectDialog change={{ type: 'delete', project }} onClose={close} />);
    expect(await loadsNewVersion()).toBe(false);
    await open({ window: boardWindow({ type: 'newBoard', project: 'p2' }) });
    await press(t.projects.cancel);
    expect(await loadsNewVersion()).toBe(true);
  });
});

it('Rename board verwirft beim Schließen wie bisher', async () => {
  const rename = { window: boardWindow({ type: 'renameBoard', board: board('A') }) };
  await open(rename);
  await type('Umzug');
  await escape();
  expect(await loadsNewVersion()).toBe(true);
  await open(rename);
  expect(field().value).toBe('Board A');
});
