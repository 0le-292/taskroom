import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import type { Task } from '@/lib/tasks';

import { queryClient } from './queryClient';
import { TaskTitle } from './TaskTitle';

/**
 * Umbenennen ohne Speichern-Knopf (Spec M1, User Stories 12 und 13): Klick auf den Titel, ändern,
 * woanders hin klicken oder Enter. Wechselt die Auswahl während des Umbenennens, landet der neue
 * Titel bei der umbenannten Task – nie bei der neu gewählten.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function task(id: string, title: string): Task {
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

const A = task('A', 'Wocheneinkauf erledigen');
const B = task('B', 'Angebot prüfen');

let container: HTMLDivElement;
let root: Root;
let onRename: ReturnType<typeof vi.fn<(id: string, title: string) => Promise<boolean>>>;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  onRename = vi.fn(() => Promise.resolve(true));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  queryClient.clear();
});

function render(current: Task, key?: string): void {
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <TaskTitle key={key} task={current} onRename={onRename} />
      </QueryClientProvider>,
    ),
  );
}

function startEditing(): HTMLInputElement {
  const heading = container.querySelector<HTMLButtonElement>('button.task-title');
  if (heading === null) {
    throw new Error('Titel nicht gefunden');
  }
  act(() => heading.click());
  const input = container.querySelector<HTMLInputElement>('input');
  if (input === null) {
    throw new Error('Eingabefeld nicht gefunden');
  }
  return input;
}

function type(input: HTMLInputElement, text: string): void {
  // Der Setter des Prototyps umgeht Reacts Wertverfolgung, damit onChange wie beim Tippen feuert.
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function press(input: HTMLInputElement, key: string): void {
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

describe('TaskTitle', () => {
  it('nennt Vorleseprogrammen den Titel, auch beim Umbenennen', () => {
    render(A);
    expect(container.querySelector('button')?.ariaLabel).toBe('Rename “Wocheneinkauf erledigen”');
    expect(startEditing().ariaLabel).toBe('Rename “Wocheneinkauf erledigen”');
  });

  it('Enter speichert den neuen Titel', () => {
    render(A);
    const input = startEditing();
    type(input, 'Wocheneinkauf Rewe');
    press(input, 'Enter');

    expect(onRename).toHaveBeenCalledExactlyOnceWith('A', 'Wocheneinkauf Rewe');
  });

  it('woanders hin klicken speichert', () => {
    render(A);
    const input = startEditing();
    type(input, 'Wocheneinkauf Rewe');
    act(() => input.blur());

    expect(onRename).toHaveBeenCalledExactlyOnceWith('A', 'Wocheneinkauf Rewe');
  });

  it('Esc verwirft die Änderung', () => {
    render(A);
    const input = startEditing();
    type(input, 'Verworfen');
    press(input, 'Escape');

    expect(onRename).not.toHaveBeenCalled();
    expect(container.textContent).toContain(A.title);
  });

  it('ein leerer Titel wird nicht gespeichert, der alte bleibt', () => {
    render(A);
    const input = startEditing();
    type(input, '   ');
    press(input, 'Enter');

    expect(onRename).not.toHaveBeenCalled();
    expect(container.textContent).toContain(A.title);
  });

  it('Wechsel zu B vor dem Speichern: der Titel landet bei A', () => {
    render(A);
    const input = startEditing();
    type(input, 'Wocheneinkauf Rewe');
    // Dieselbe Komponente zeigt nun B.
    render(B);

    expect(onRename).toHaveBeenCalledExactlyOnceWith('A', 'Wocheneinkauf Rewe');
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain(B.title);
  });

  it('Wechsel zu B, wobei die Ansicht von A verschwindet: der Titel landet bei A', () => {
    render(A, 'A');
    const input = startEditing();
    type(input, 'Wocheneinkauf Rewe');
    render(B, 'B');

    expect(onRename).toHaveBeenCalledExactlyOnceWith('A', 'Wocheneinkauf Rewe');
  });

  it('behält nach einem Kartenwechsel den fehlgeschlagenen Entwurf nur an A', async () => {
    let fail!: () => void;
    onRename.mockImplementationOnce(() => new Promise((resolve) => (fail = () => resolve(false))));
    render(A, 'A');
    type(startEditing(), 'Einkauf für Freitag');
    render(B, 'B');
    await act(async () => {
      fail();
      await Promise.resolve();
    });
    expect(container.querySelector('input')).toBeNull();

    render(A, 'A');
    const retry = container.querySelector('input');
    expect(retry?.value).toBe('Einkauf für Freitag');
    expect(container.textContent).toContain(t.capture.notSaved);
    if (retry) press(retry, 'Enter');
    await act(async () => Promise.resolve());
    render(B, 'B');
    render(A, 'A');
    expect(onRename).toHaveBeenNthCalledWith(2, A.id, 'Einkauf für Freitag');
    expect(container.querySelector('input')).toBeNull();
  });

  it('ein verspäteter Fehler überschreibt keine neuere Änderung derselben Karte', async () => {
    let fail!: () => void;
    onRename.mockImplementationOnce(() => new Promise((resolve) => (fail = () => resolve(false))));
    render(A, 'A');
    type(startEditing(), 'Erster Titel');
    render(B, 'B');
    render(A, 'A');
    const input = startEditing();
    type(input, 'Neuer Titel');
    press(input, 'Enter');
    await act(async () => {
      await Promise.resolve();
      fail();
      await Promise.resolve();
    });
    render(B, 'B');
    render(A, 'A');
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).not.toContain(t.capture.notSaved);
  });

  it('scheitert das Speichern, bleibt der neue Titel mit Hinweis im Feld', async () => {
    onRename.mockResolvedValueOnce(false);
    render(A);
    const input = startEditing();
    type(input, 'Wocheneinkauf Rewe');
    press(input, 'Enter');
    await act(async () => {
      await Promise.resolve();
    });

    expect(container.querySelector('input')?.value).toBe('Wocheneinkauf Rewe');
    expect(container.textContent).toContain(t.capture.notSaved);
  });
});
