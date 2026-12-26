import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installPressFeedback } from './pressFeedback';

let remove: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.style.setProperty('--press-delay-touch', '70ms');
  // A minified stylesheet writes seconds.
  document.documentElement.style.setProperty('--press-minimum', '.11s');
  document.body.innerHTML = `
    <ul><li class="task-row"><button class="task-check"></button><a href="#a" class="task-row-link"><span>A</span></a></li></ul>
    <button id="off" disabled></button><p>Text</p>`;
  remove = installPressFeedback();
});
afterEach(() => {
  remove();
  vi.useRealTimers();
});

const find = (selector: string): Element => {
  const element = document.querySelector(selector);
  if (!element) throw new Error(selector);
  return element;
};
function point(type: string, target: Element, pointerType: string, clientY = 0): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerType, isPrimary: true, clientY }),
  );
}
const pressed = (): string[] =>
  [...document.querySelectorAll('[data-pressed]')].map((element) => element.className);

it('zeigt mit der Maus sofort Druck und lässt danach nichts hängen', () => {
  point('pointerdown', find('.task-check'), 'mouse');
  expect(pressed()).toEqual(['task-check']);
  point('pointerup', find('.task-check'), 'mouse');
  vi.runAllTimers();
  expect(pressed()).toEqual([]);
});

it('bleibt gedrückt, wenn dabei ein anderes Feld den Fokus verliert', () => {
  point('pointerdown', find('.task-check'), 'mouse');
  find('.task-row-link').dispatchEvent(new FocusEvent('blur'));
  expect(pressed()).toEqual(['task-check']);
  window.dispatchEvent(new FocusEvent('blur'));
  expect(pressed()).toEqual([]);
});

it('drückt beim Tippen auf den Titel die ganze Zeile', () => {
  point('pointerdown', find('.task-row-link span'), 'mouse');
  expect(pressed()).toEqual(['task-row']);
});

it('zeigt auch ein ganz kurzes Tippen', () => {
  point('pointerdown', find('.task-check'), 'touch');
  vi.advanceTimersByTime(20);
  expect(pressed()).toEqual([]);
  point('pointerup', find('.task-check'), 'touch');
  expect(pressed()).toEqual(['task-check']);
  vi.advanceTimersByTime(100);
  expect(pressed()).toEqual(['task-check']);
  vi.advanceTimersByTime(20);
  expect(pressed()).toEqual([]);
});

it('blitzt beim Scrollen nicht auf', () => {
  point('pointerdown', find('.task-row-link'), 'touch');
  point('pointermove', find('.task-row-link'), 'touch', 30);
  vi.advanceTimersByTime(500);
  expect(pressed()).toEqual([]);
  point('pointercancel', find('.task-row-link'), 'touch');
  point('pointerdown', find('.task-row-link'), 'touch');
  vi.advanceTimersByTime(80);
  expect(pressed()).toEqual(['task-row']);
  point('pointercancel', find('.task-row-link'), 'touch');
  expect(pressed()).toEqual([]);
});

it('reagiert nur auf Bedienbares', () => {
  point('pointerdown', find('#off'), 'mouse');
  point('pointerdown', find('p'), 'mouse');
  expect(pressed()).toEqual([]);
});
