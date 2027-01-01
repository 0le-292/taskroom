/// <reference lib="dom" />

import type { Locator } from '@playwright/test';

/**
 * A finger on `start`, pulled down by `distance`. Playwright has no touch drag for WebKit and Firefox, so the page
 * gets the events itself. The browser does not scroll by them: a test scrolls the list beforehand.
 */
export async function finger(start: Locator, distance: number): Promise<void> {
  await start.evaluate(async (element, distance) => {
    const box = element.getBoundingClientRect();
    const clientX = box.x + box.width / 2;
    const from = box.y + Math.min(box.height / 2, 20);
    const send = (type: string, clientY: number) => {
      const touch = { identifier: 1, target: element, clientX, clientY };
      const touches = type === 'touchend' ? [] : [touch];
      const event = new Event(type, { bubbles: true, cancelable: true });
      element.dispatchEvent(Object.assign(event, { touches, changedTouches: [touch] }));
      return new Promise(requestAnimationFrame);
    };
    await send('touchstart', from);
    for (let step = 1; step <= 8; step += 1) {
      await send('touchmove', from + (distance * step) / 8);
    }
    await send('touchend', from + distance);
  }, distance);
}
