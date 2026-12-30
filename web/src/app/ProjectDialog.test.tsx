import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { Project } from '@/lib/tasks';

/** Fenster `New project` / `Edit project` (Spec M8, Punkte 12 und 16; DESIGN.md 6.1 und 8.5). */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal('__COMMON_SYMBOLS__', [
  { key: 'lucide:folder', title: 'Folder', keywords: '', drawing: [['path', { d: 'M0 0' }]] },
]);

const updateProject = vi.fn<(id: string, change: object) => Promise<void>>();
const createProject =
  vi.fn<(id: string, name: string, area: string, display: object) => Promise<void>>();
vi.mock('@/lib/tasks', async (original) => ({
  ...(await original<object>()),
  updateProject,
  createProject,
}));

const { ProjectDialog } = await import('./ProjectActions');
const { queryClient } = await import('./queryClient');

const project: Project = {
  id: 'p1',
  owner: 'u1',
  name: 'Umzug',
  area: 'personal',
  color: 'amber',
  symbol: 'lucide:package',
  hide_progress: false,
  created: '',
  updated: '',
};

const perform = (action: () => void) =>
  act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve));
    await new Promise((resolve) => setTimeout(resolve));
  });

let root: Root;
let host: HTMLElement;
let answerCatalog: (response: Response) => void;
const catalog = vi.fn<() => Promise<Response>>();

const input = (label: string) =>
  document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const type = (label: string, text: string) =>
  perform(() => {
    const field = input(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = () =>
  perform(() =>
    document
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
const open = (change: Parameters<typeof ProjectDialog>[0]['change']) =>
  perform(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ProjectDialog change={change} onClose={vi.fn()} />
      </QueryClientProvider>,
    ),
  );

beforeEach(() => {
  vi.clearAllMocks();
  queryClient.clear();
  updateProject.mockResolvedValue();
  createProject.mockResolvedValue();
  catalog.mockImplementation(() => new Promise((resolve) => (answerCatalog = resolve)));
  vi.stubGlobal('fetch', (url: string) =>
    url.endsWith('catalog.json') ? catalog() : Promise.reject(new Error('offline')),
  );
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await perform(() => root.unmount());
  host.remove();
});

it('Edit project sendet nur, was geändert wurde, und überschreibt nichts von einem anderen Gerät', async () => {
  await open({ type: 'edit', project });
  await type(t.projects.name, 'Umzug 2027');
  await submit();
  expect(updateProject).toHaveBeenLastCalledWith('p1', { name: 'Umzug 2027' });

  await perform(() => document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  await submit();
  expect(updateProject).toHaveBeenLastCalledWith('p1', { name: 'Umzug 2027', hide_progress: true });
});

it('New project speichert die Farbe, die das Fenster zeigt', async () => {
  await open({ type: 'create' });
  await type(t.projects.name, 'Garten');
  await perform(() => document.querySelector<HTMLInputElement>('input[name=area]')!.click());
  const shown = document.querySelector('form')!.dataset.projectColor;
  await submit();
  expect(createProject.mock.calls[0]?.[3]).toMatchObject({ color: shown });
});

it('Solange die Sammlung lädt, behauptet die Suche nicht, es gebe nichts', async () => {
  await open({ type: 'edit', project });
  await type(t.projects.searchSymbols, 'github');
  expect(host.ownerDocument.body.textContent).not.toContain(t.projects.noSymbols);
  expect(host.ownerDocument.body.textContent).toContain(t.inbox.loading);

  const github = { key: 'logo:github', title: 'GitHub', keywords: '', drawing: [] };
  await perform(() => answerCatalog(Response.json([github])));
  expect(input(t.projects.searchSymbols).value).toBe('github');
  expect(document.querySelector('button[aria-label="GitHub"]')).not.toBeNull();
  await type(t.projects.searchSymbols, 'zzz');
  expect(document.body.textContent).toContain(t.projects.noSymbols);
});

it('Lädt die Sammlung nicht, sagt die Suche das und lässt sich wiederholen', async () => {
  catalog.mockRejectedValueOnce(new Error('offline'));
  await open({ type: 'edit', project });
  await type(t.projects.searchSymbols, 'github');
  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    t.projects.symbolsLoadFailed,
  );
  expect(document.body.textContent).not.toContain(t.projects.noSymbols);
  await perform(() =>
    [...document.querySelectorAll('button')]
      .find((button) => button.textContent === t.inbox.retry)!
      .click(),
  );
  expect(catalog).toHaveBeenCalledTimes(2);
});
