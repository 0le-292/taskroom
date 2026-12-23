import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { Task } from '@/lib/tasks';

import { queryClient } from './queryClient';
import { saveTaskNote, type NoteResult } from './taskCommands';
import { TaskNote } from './TaskNote';
import { showToast } from './toast';

/** Scheitert das Speichern der Note, erfährt man es auch nach dem Verlassen der Task (Spec M3, 3). */

vi.mock('./taskCommands', () => ({ saveTaskNote: vi.fn(), refreshTask: vi.fn() }));
vi.mock('./toast', () => ({ showToast: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = { id: 'A', note: 'Alt' } as Task;
const B = { id: 'B', note: 'Andere' } as Task;

let container: HTMLDivElement;
let root: Root;
let answer: (result: NoteResult) => void;

beforeEach(() => {
  vi.mocked(showToast).mockClear();
  vi.mocked(saveTaskNote).mockImplementation(
    () => new Promise<NoteResult>((resolve) => (answer = resolve)),
  );
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  queryClient.clear();
});

function open(task: Task): void {
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <TaskNote key={task.id} task={task} />
      </QueryClientProvider>,
    ),
  );
}

function typeNote(text: string): void {
  act(() => container.querySelector<HTMLButtonElement>('button.task-note-label')!.click());
  const field = container.querySelector('textarea')!;
  const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  act(() => {
    value?.set?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function finishSaving(saved: boolean): Promise<void> {
  await act(async () => {
    answer({ kind: saved ? 'saved' : 'failed' });
    await new Promise((resolve) => setTimeout(resolve));
  });
}

it('meldet einen Fehler, wenn die Task schon verlassen ist, und behält den Text', async () => {
  open(A);
  typeNote('Neu');
  open(B);
  await finishSaving(false);
  expect(showToast).toHaveBeenCalledWith({ kind: 'notSaved' });

  open(A);
  expect(container.textContent).toContain('Neu');
  expect(container.textContent).toContain(t.note.notSaved);
});

it('bleibt still, wenn das Speichern nach dem Verlassen gelingt', async () => {
  open(A);
  typeNote('Neu');
  open(B);
  await finishSaving(true);
  expect(showToast).not.toHaveBeenCalled();
});

it('zeigt den Fehler nur neben der Note, solange die Task offen ist', async () => {
  open(A);
  typeNote('Neu');
  act(() => container.querySelector('textarea')!.blur());
  await finishSaving(false);
  expect(showToast).not.toHaveBeenCalled();
  expect(container.textContent).toContain(t.note.notSaved);
});

const field = () => container.querySelector('textarea');
const button = (name: string) =>
  [...container.querySelectorAll('button')].find(({ textContent }) => textContent === name);

it('zeigt im geöffneten Feld den neueren Text eines anderen Geräts, solange nichts getippt ist', () => {
  open(A);
  act(() => container.querySelector<HTMLButtonElement>('button.task-note-label')!.click());
  open({ ...A, note: 'Alt. Vom iPhone ergänzt.' });
  expect(field()?.value).toBe('Alt. Vom iPhone ergänzt.');
});

it('folgt nach dem Speichern wieder dem gespeicherten Stand', async () => {
  open(A);
  typeNote('Neu');
  act(() => field()!.blur());
  act(() => container.querySelector<HTMLButtonElement>('button.task-note-label')!.click());
  await finishSaving(true);
  open({ ...A, note: 'Neu. Vom iPhone ergänzt.' });
  expect(field()?.value).toBe('Neu. Vom iPhone ergänzt.');
});

describe('Konflikt', () => {
  async function conflict(own: string, other: string): Promise<void> {
    open(A);
    typeNote(own);
    act(() => field()!.blur());
    await act(async () => {
      answer({ kind: 'conflict', note: other });
      await new Promise((resolve) => setTimeout(resolve));
    });
    open({ ...A, note: other });
  }

  it('zeigt den eigenen Text, die andere Fassung und beide Knöpfe', async () => {
    await conflict('Meins', 'Vom iPhone');
    expect(container.textContent).toContain('Meins');
    expect(container.querySelector('.task-note-other')?.textContent).toBe('Vom iPhone');
    expect(button(t.note.keepOwn)).toBeDefined();
    expect(button(t.note.takeOther)).toBeDefined();
  });

  it('fragt auch, wenn der eigene Text leer ist', async () => {
    await conflict('', 'Vom iPhone');
    expect(button(t.note.keepOwn)).toBeDefined();
  });

  it('übernimmt die andere Fassung', async () => {
    await conflict('Meins', 'Vom iPhone');
    await act(async () => {
      button(t.note.takeOther)!.click();
      await new Promise((resolve) => setTimeout(resolve));
    });
    expect(container.textContent).toContain('Vom iPhone');
    expect(container.textContent).not.toContain('Meins');
    expect(button(t.note.keepOwn)).toBeUndefined();
  });
});
