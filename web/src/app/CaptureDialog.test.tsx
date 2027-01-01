import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';

/**
 * New task (Spec M1, Stories 5 bis 9): Ein abgeschickter Titel geht nie still verloren, auch nicht nach Cancel oder
 * Esc. Ein angefangener bleibt nach Esc, Tippen daneben und Wegwischen stehen; nur Cancel verwirft ihn (#138).
 */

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

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const escape = () =>
  perform(() =>
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  );
const tapBeside = () =>
  perform(() => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      dialog()!.parentElement!.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    }
  });
const cancel = () =>
  perform(() =>
    [...dialog()!.querySelectorAll('button')]
      .find(({ textContent }) => textContent === t.capture.cancel)!
      .click(),
  );
/** Keeps the next save open until the test answers it. */
function holdSave(): { succeed: () => void; fail: () => void } {
  const answer = { succeed: () => undefined as void, fail: () => undefined as void };
  captureNewTask.mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        answer.succeed = resolve;
        answer.fail = () => reject(new Error('offline'));
      }),
  );
  return answer;
}
/** Opens New task again and again and adds what stands there, until it is empty. */
async function addAllThatCameBack(): Promise<string[]> {
  const found: string[] = [];
  for (let count = 0; count < 5; count++) {
    await open();
    const { value } = field();
    if (value === '') break;
    found.push(value);
    captureNewTask.mockResolvedValueOnce();
    await submit();
    expect(dialog()).toBeNull();
  }
  return found;
}

beforeEach(() => {
  vi.resetAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  // What is left stays for the session, also for the next test.
  for (let count = 0; count < 5; count++) {
    await perform(close);
    await open();
    if (field().value === '') break;
    await cancel();
  }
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

describe('angefangener Titel (#138)', () => {
  it.each([
    ['Esc', escape],
    ['Tippen daneben', tapBeside],
  ])('bleibt nach %s stehen', async (_, leave) => {
    await open();
    await type('Angebot prü');
    await leave();
    expect(dialog()).toBeNull();
    await open();
    expect(field().value).toBe('Angebot prü');
    // Only started, nothing has failed.
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(captureNewTask).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('bleibt auch beim zweiten Schliessen stehen, mit der letzten Änderung', async () => {
    await open();
    await type('Angebot');
    await escape();
    await open();
    await type('Angebot prüfen');
    await escape();
    await open();
    expect(field().value).toBe('Angebot prüfen');
  });

  it('ist weg, wenn ihn der Nutzer selbst gelöscht hat', async () => {
    await open();
    await type('Angebot prüfen');
    await escape();
    await open();
    await type('');
    await escape();
    await open();
    expect(field().value).toBe('');
  });

  it('Cancel verwirft ihn, auch einen, der schon einmal stehen blieb', async () => {
    await open();
    await type('Angebot prüfen');
    await escape();
    await open();
    await cancel();
    expect(dialog()).toBeNull();
    await open();
    expect(field().value).toBe('');
  });

  it('nach Add ist das Feld leer, und der nächste Titel wird eine eigene Task', async () => {
    captureNewTask.mockResolvedValue();
    await open();
    await type('Angebot prüfen');
    await escape();
    await open();
    await submit();
    expect(dialog()).toBeNull();
    await open();
    expect(field().value).toBe('');
    await type('Milch kaufen');
    await submit();
    const [[firstId, first], [secondId, second]] = captureNewTask.mock.calls as [
      [string, string],
      [string, string],
    ];
    expect([first, second]).toEqual(['Angebot prüfen', 'Milch kaufen']);
    expect(secondId).not.toBe(firstId);
  });
});

describe('Schliessen rund um das Speichern: nie zwei Tasks, nie ein verlorener Titel (#138)', () => {
  it('Esc während des Speicherns: Das Feld ist beim nächsten Öffnen leer, vor und nach der Antwort', async () => {
    const save = holdSave();
    await open();
    await type('Milch kaufen');
    await submit();
    await escape();
    // With the title still there, a second Add would look like the right thing to do.
    await open();
    expect(field().value).toBe('');
    await perform(() => save.succeed());
    expect(field().value).toBe('');
    await escape();
    await open();
    expect(field().value).toBe('');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Esc während des Speicherns, es scheitert: Der zweite Versuch nutzt dieselbe ID', async () => {
    const save = holdSave();
    await open();
    await type('Milch kaufen');
    await submit();
    await escape();
    await perform(() => save.fail());
    expect(showToast).toHaveBeenCalledExactlyOnceWith({ kind: 'notSaved' });
    expect(await addAllThatCameBack()).toEqual(['Milch kaufen']);
    const [first, second] = captureNewTask.mock.calls;
    expect(second).toEqual(first);
    expect(captureNewTask).toHaveBeenCalledTimes(2);
  });

  it('erst gescheitert, dann Esc: Titel und ID bleiben', async () => {
    captureNewTask.mockRejectedValueOnce(new Error('offline'));
    await open();
    await type('Milch kaufen');
    await submit();
    await escape();
    expect(await addAllThatCameBack()).toEqual(['Milch kaufen']);
    // The first attempt may have arrived after all.
    const [first, second] = captureNewTask.mock.calls;
    expect(second).toEqual(first);
  });

  it('erst gescheitert, dann Cancel: Der nächste Titel überschreibt keine angekommene Task', async () => {
    captureNewTask.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce();
    await open();
    await type('Milch kaufen');
    await submit();
    await cancel();
    await open();
    expect(field().value).toBe('');
    await type('Brot kaufen');
    await submit();
    const [first, second] = captureNewTask.mock.calls;
    expect(second?.[1]).toBe('Brot kaufen');
    expect(second?.[0]).not.toBe(first?.[0]);
  });

  it('beim Speichern weitergetippt, dann Esc: Der neue Text bleibt und wird eine eigene Task', async () => {
    const save = holdSave();
    await open();
    await type('Milch');
    await submit();
    await type('Milch und Brot');
    await escape();
    await perform(() => save.succeed());
    expect(await addAllThatCameBack()).toEqual(['Milch und Brot']);
    const [first, second] = captureNewTask.mock.calls;
    // The saved task has used up its ID: the same one would rename it.
    expect(second?.[0]).not.toBe(first?.[0]);
  });

  it('ein gescheiterter und ein angefangener Titel kommen beide zurück, jeder für sich', async () => {
    const save = holdSave();
    await open();
    await type('Milch kaufen');
    await submit();
    await escape();
    await open();
    await type('Brot kaufen');
    await perform(() => save.fail());
    // What is being typed right now is not touched.
    expect(field().value).toBe('Brot kaufen');
    await escape();

    const found = await addAllThatCameBack();
    expect(found.toSorted()).toEqual(['Brot kaufen', 'Milch kaufen']);
    const ids = new Map(captureNewTask.mock.calls.map(([id, title]) => [id, title]));
    expect([...ids.values()].toSorted()).toEqual(['Brot kaufen', 'Milch kaufen']);
  });

  it('zwei Titel scheitern nach dem Schliessen: Beide kommen zurück', async () => {
    const saves = [];
    for (const title of ['Milch kaufen', 'Brot kaufen']) {
      saves.push(holdSave());
      await open();
      await type(title);
      await submit();
      await escape();
    }
    for (const save of saves) await perform(() => save.fail());
    expect((await addAllThatCameBack()).toSorted()).toEqual(['Brot kaufen', 'Milch kaufen']);
    // Two tasks in four attempts.
    expect(captureNewTask).toHaveBeenCalledTimes(4);
    expect(new Set(captureNewTask.mock.calls.map(([id]) => id)).size).toBe(2);
  });
});
