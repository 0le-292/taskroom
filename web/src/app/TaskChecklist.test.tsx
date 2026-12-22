import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { ChecklistItem } from '@/lib/checklist';
import type * as ChecklistItems from '@/lib/checklistItems';

const server = vi.hoisted(() => ({
  list: vi.fn<() => Promise<ChecklistItem[]>>(),
  add: vi.fn<() => Promise<ChecklistItem>>(),
  remove: vi.fn<() => Promise<ChecklistItem>>(),
}));
vi.mock(import('@/lib/checklistItems'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    checklistQuery: ((taskId: string) => ({
      ...original.checklistQuery(taskId),
      queryFn: server.list,
    })) as unknown as typeof ChecklistItems.checklistQuery,
    addChecklistItem: server.add,
    deleteChecklistItem: server.remove,
  };
});

const { queryClient } = await import('./queryClient');
const { TaskChecklist } = await import('./TaskChecklist');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item: ChecklistItem = {
  id: 'a',
  owner: 'u1',
  task: 't1',
  title: 'Boxes',
  done: false,
  position: 1,
  created: '2026-12-20 10:00:00.000Z',
  updated: '2026-12-20 10:00:00.000Z',
};

let note: HTMLInputElement;
let container: HTMLDivElement;
let root: Root;

/** Lässt Antworten und gebündelte Meldungen des Zwischenspeichers durch. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

async function show(key: string): Promise<void> {
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <TaskChecklist key={key} taskId="t1" />
      </QueryClientProvider>,
    ),
  );
  await settle();
}

const field = () => container.querySelector<HTMLInputElement>('.checklist-add input')!;

function type(text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field(), text);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  note = document.body.appendChild(document.createElement('input'));
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

it('bringt einen gescheiterten Punkt auch nach dem Wechsel der Task ins Feld zurück', async () => {
  server.list.mockResolvedValue([item]);
  let fail = (): void => undefined;
  server.add.mockReturnValue(
    new Promise((_, reject) => (fail = () => reject(new Error('Antwort verloren')))),
  );
  await show('first visit');
  type('Tape');
  act(() => container.querySelector('form')?.requestSubmit());
  await show('second visit');
  type('Pen');
  fail();
  await settle();
  expect(field().value).toBe('Tape Pen');
});

it('nimmt der Note nicht den Fokus, wenn der letzte Punkt verschwindet', async () => {
  server.list.mockResolvedValue([item]);
  let answer = (): void => undefined;
  server.remove.mockReturnValue(new Promise((resolve) => (answer = () => resolve(item))));
  await show('visit');
  act(() =>
    container.querySelector<HTMLElement>(`[aria-label="${t.checklist.delete('Boxes')}"]`)?.click(),
  );
  act(() => note.focus());
  server.list.mockResolvedValue([]);
  answer();
  await settle();
  expect(container.textContent).toBe(t.checklist.add);
  expect(document.activeElement).toBe(note);
});
