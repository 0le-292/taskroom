import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';

import { BerlinDayContext } from './berlinDay';
import { ToastBar } from './ToastBar';
import { changeToast, dismissToast, isUndoOffered, showToast } from './toast';

/**
 * Mehrere Undo (#138): bis zu drei Meldungen übereinander, die neueste unten, jede mit eigenem Undo und
 * eigenen 10 Sekunden.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;

/** One that is only still there as a picture of itself (useLeaveMotion) is gone for the app. */
const shown = () => [...host.querySelectorAll<HTMLElement>('[role="status"] .toast:not([inert])')];
/** From top to bottom, without the text of the button. */
const texts = () =>
  shown().map((toast) => {
    const copy = toast.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('button').forEach((button) => button.remove());
    return copy.textContent;
  });
/** The titles, from top to bottom. */
const titles = () => texts().map((text) => /[A-Z]-Task/.exec(text)?.[0]);

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const perform = <T,>(action: () => T): Promise<T> => act(async () => Promise.resolve(action()));
const complete = (title: string, undo: () => void = () => undefined) =>
  perform(() => showToast({ kind: 'completed', title, undo }));
const press = (title: string) =>
  perform(() => {
    const button = shown()
      .find((toast) => toast.textContent.includes(title))
      ?.querySelector('button');
    expect(button?.textContent).toBe(t.toast.undo);
    button?.click();
  });

beforeEach(async () => {
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await perform(() =>
    root.render(
      <BerlinDayContext value="2026-12-31">
        <ToastBar />
      </BerlinDayContext>,
    ),
  );
});

afterEach(async () => {
  // The messages live outside React: let the last ones run out.
  await wait(60_000);
  expect(shown()).toHaveLength(0);
  await perform(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

it('zeigt drei Meldungen übereinander, die neueste unten, jede mit ihrem Titel', async () => {
  await complete('A-Task');
  await perform(() => showToast({ kind: 'deleted', title: 'B-Task', undo: () => undefined }));
  await perform(() =>
    showToast({
      kind: 'completed',
      title: 'C-Task',
      nextDate: '2027-01-31',
      undo: () => undefined,
    }),
  );
  expect(titles()).toEqual(['A-Task', 'B-Task', 'C-Task']);
  const [first, second, third] = texts();
  expect(first).toMatch(new RegExp(`^${t.toast.completed}.*A-Task$`));
  expect(second).toMatch(new RegExp(`^${t.toast.deleted}.*B-Task$`));
  expect(third).toMatch(new RegExp(`^${t.toast.completedNext('31.01.2027')}.*C-Task$`));
  await perform(() =>
    root.render(
      <BerlinDayContext value="2027-01-01">
        <ToastBar />
      </BerlinDayContext>,
    ),
  );
  expect(texts()[2]).toMatch(new RegExp(`^${t.toast.completedNext('31.01.')}.*C-Task$`));
});

describe('Undo', () => {
  it.each([
    ['die älteste zuerst', ['A-Task', 'B-Task', 'C-Task']],
    ['die neueste zuerst', ['C-Task', 'B-Task', 'A-Task']],
    ['die mittlere zuerst', ['B-Task', 'C-Task', 'A-Task']],
  ])('holt in jeder Reihenfolge genau das Seine zurück: %s', async (_, order) => {
    const undone: string[] = [];
    for (const title of ['A-Task', 'B-Task', 'C-Task']) {
      await complete(title, () => undone.push(title));
    }
    for (const [index, title] of order.entries()) {
      await press(title);
      expect(undone).toEqual(order.slice(0, index + 1));
      expect(titles().toSorted()).toEqual(order.slice(index + 1).toSorted());
    }
  });

  it('unterscheidet zwei Meldungen mit demselben Titel', async () => {
    const first = vi.fn();
    const second = vi.fn();
    await complete('A-Task', first);
    await complete('A-Task', second);
    expect(shown()).toHaveLength(2);
    await perform(() => shown()[0]?.querySelector('button')?.click());
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(shown()).toHaveLength(1);
    await perform(() => shown()[0]?.querySelector('button')?.click());
    expect(second).toHaveBeenCalledOnce();
  });
});

describe('Zeit', () => {
  it('jede Meldung bleibt ihre eigenen 10 Sekunden', async () => {
    await complete('A-Task');
    await wait(4_000);
    await complete('B-Task');
    await wait(4_000);
    await complete('C-Task');
    await wait(1_999);
    expect(titles()).toEqual(['A-Task', 'B-Task', 'C-Task']);
    await wait(1);
    expect(titles()).toEqual(['B-Task', 'C-Task']);
    await wait(3_999);
    expect(titles()).toEqual(['B-Task', 'C-Task']);
    await wait(1);
    expect(titles()).toEqual(['C-Task']);
    await wait(3_999);
    expect(titles()).toEqual(['C-Task']);
    await wait(1);
    expect(titles()).toEqual([]);
  });

  it('eine vierte verdrängt nur die älteste, die übrigen Zeiten laufen weiter', async () => {
    const undoOldest = vi.fn();
    await complete('A-Task', undoOldest);
    await wait(2_000);
    await complete('B-Task');
    await wait(2_000);
    await complete('C-Task');
    await wait(2_000);
    await complete('D-Task');
    expect(titles()).toEqual(['B-Task', 'C-Task', 'D-Task']);
    // The time of the first one runs out now and must not take another one with it.
    await wait(4_000);
    expect(titles()).toEqual(['B-Task', 'C-Task', 'D-Task']);
    await wait(2_000);
    expect(titles()).toEqual(['C-Task', 'D-Task']);
    await wait(2_000);
    expect(titles()).toEqual(['D-Task']);
    await wait(2_000);
    expect(titles()).toEqual([]);
    expect(undoOldest).not.toHaveBeenCalled();
  });

  it('Undo an einer Meldung ändert die Zeit der anderen nicht', async () => {
    await complete('A-Task');
    await wait(5_000);
    await complete('B-Task');
    await wait(1_000);
    await press('A-Task');
    await wait(8_999);
    expect(titles()).toEqual(['B-Task']);
    await wait(1);
    expect(titles()).toEqual([]);
  });
});

describe('Berichtigen und Schliessen trifft nur die eigene Meldung', () => {
  it('auch wenn sie nicht mehr die neueste ist', async () => {
    const first = await perform(() =>
      showToast({
        kind: 'completed',
        title: 'A-Task',
        nextDate: '2027-01-31',
        undo: () => undefined,
      }),
    );
    await wait(3_000);
    await perform(() =>
      showToast({
        kind: 'completed',
        title: 'B-Task',
        nextDate: '2027-02-28',
        undo: () => undefined,
      }),
    );
    await perform(() => changeToast(first, { nextDate: null }));
    expect(titles()).toEqual(['A-Task', 'B-Task']);
    expect(texts()[0]).not.toContain('31.01.2027');
    expect(texts()[1]).toContain('28.02.2027');
    // A correction does not start the time again.
    await wait(7_000);
    expect(titles()).toEqual(['B-Task']);

    // Gone: neither may bring it back or touch the other one.
    await perform(() => changeToast(first, { nextDate: '2027-03-31' }));
    await perform(() => dismissToast(first));
    expect(titles()).toEqual(['B-Task']);
    expect(texts()[0]).toContain('28.02.2027');
  });

  it('Schliessen lässt die neuere stehen', async () => {
    const first = await complete('A-Task');
    await complete('B-Task');
    await perform(() => dismissToast(first));
    expect(titles()).toEqual(['B-Task']);
  });
});

describe('isUndoOffered: Solange lädt die App keine neue Fassung', () => {
  it('gilt, solange irgendein Undo zu sehen ist, auch unter neueren Meldungen', async () => {
    expect(isUndoOffered()).toBe(false);
    await complete('A-Task');
    await wait(5_000);
    await perform(() => showToast({ kind: 'notSaved' }));
    expect(isUndoOffered()).toBe(true);
    await wait(5_000);
    expect(shown()).toHaveLength(1);
    expect(isUndoOffered()).toBe(false);
  });

  it('endet, wenn die Meldung mit dem letzten Undo verdrängt wurde', async () => {
    await complete('A-Task');
    for (let count = 0; count < 3; count++) {
      expect(isUndoOffered()).toBe(true);
      await perform(() => showToast({ kind: 'notSaved' }));
    }
    expect(shown()).toHaveLength(3);
    expect(isUndoOffered()).toBe(false);
  });
});

it('lässt auch eine Meldung aus der Mitte als Bild ausblenden', async () => {
  // jsdom has no animations: this one never ends.
  Object.assign(Element.prototype, {
    getAnimations: () => [{ finished: new Promise(() => undefined) } as unknown as Animation],
  });
  try {
    for (const title of ['A-Task', 'B-Task', 'C-Task']) await complete(title);
    await press('B-Task');
    expect(titles()).toEqual(['A-Task', 'C-Task']);
    const pictures = [...host.querySelectorAll('.toast[inert]')];
    expect(pictures.map((picture) => picture.textContent)).toEqual([
      expect.stringContaining('B-Task'),
    ]);
  } finally {
    Reflect.deleteProperty(Element.prototype, 'getAnimations');
  }
});
