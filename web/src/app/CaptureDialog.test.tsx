import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';

/** New task (Spec M1, Stories 5 bis 9): Ein Titel geht nie still verloren, auch nicht nach Cancel oder Esc. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const captureNewTask = vi.fn<(id: string, title: string) => Promise<void>>();
const showToast = vi.fn<(toast: { kind: string }) => void>();
vi.mock('./taskCommands', () => ({ captureNewTask }));
vi.mock('./toast', () => ({ showToast }));

const { CaptureDialog } = await import('./CaptureDialog');

const perform = (action: () => void) =>
  act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve));
  });

let root: Root;
let host: HTMLElement;

const open = () => perform(() => root.render(<CaptureDialog onClose={close} />));
const close = () => root.render(null);
const field = () => document.querySelector<HTMLInputElement>(`[aria-label="${t.capture.field}"]`)!;
const type = (text: string) =>
  perform(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = () =>
  perform(() =>
    field().form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );

beforeEach(() => {
  vi.resetAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await perform(() => root.unmount());
  host.remove();
});

it('Fenster während des Speicherns geschlossen, Speichern scheitert: Meldung, und der Titel ist wieder da', async () => {
  let fail: () => void = () => undefined;
  captureNewTask.mockImplementationOnce(
    () => new Promise((_, reject) => (fail = () => reject(new Error('offline')))),
  );
  await open();
  await type('Milch kaufen');
  await submit();
  await perform(close);
  expect(showToast).not.toHaveBeenCalled();
  await perform(() => fail());
  expect(showToast).toHaveBeenCalledExactlyOnceWith({ kind: 'notSaved' });

  await open();
  expect(field().value).toBe('Milch kaufen');
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(t.capture.notSaved);
  captureNewTask.mockResolvedValueOnce();
  await submit();
  // Dieselbe ID: Kam die erste Anfrage doch an, entsteht keine zweite Task.
  const [first, second] = captureNewTask.mock.calls;
  expect(second).toEqual(first);
  expect(field()).toBeNull();

  await open();
  expect(field().value).toBe('');
});

it('Fenster während des Speicherns geschlossen, Speichern gelingt: keine Meldung, leeres Feld', async () => {
  let save: () => void = () => undefined;
  captureNewTask.mockImplementationOnce(() => new Promise((resolve) => (save = resolve)));
  await open();
  await type('Brot kaufen');
  await submit();
  await perform(close);
  await perform(() => save());
  expect(showToast).not.toHaveBeenCalled();
  await open();
  expect(field().value).toBe('');
});

it('Offenes Fenster: Der Titel bleibt stehen, ohne zusätzliche Meldung', async () => {
  captureNewTask.mockRejectedValueOnce(new Error('offline'));
  await open();
  await type('Käse kaufen');
  await submit();
  expect(field().value).toBe('Käse kaufen');
  expect(showToast).not.toHaveBeenCalled();
});
