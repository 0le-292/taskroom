import { act, type PointerEvent as ReactPointerEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useMouseDrag, type MouseDrag } from './mouseDrag';

/** Was beim Ziehen von Cards und Periods gleich ist (#155): ab wann es ein Ziehen ist, loslassen, abbrechen und `Esc`. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const shown = {
  follow: vi.fn<MouseDrag['follow']>(),
  drop: vi.fn<MouseDrag['drop']>(),
  clear: vi.fn<MouseDrag['clear']>(),
};
const clicked = vi.fn();
let root: Root;
let host: HTMLElement;
let startDrag: ReturnType<typeof useMouseDrag>;

function View(): React.JSX.Element {
  const start = useMouseDrag();
  return <button ref={() => void (startDrag = start)} onClick={clicked} />;
}

const press = (drag: Partial<MouseDrag> = {}) =>
  startDrag({ pointerId: 1, clientX: 100, clientY: 100 } as ReactPointerEvent, {
    ...shown,
    ...drag,
  });
function pointer(type: string, clientX: number, pointerId = 1): void {
  window.dispatchEvent(
    Object.assign(new MouseEvent(type, { clientX, clientY: 100 }), { pointerId }),
  );
}
/** Der Browser schickt nach dem Loslassen noch einen Klick. */
function release(clientX: number): void {
  pointer('pointerup', clientX);
  host.querySelector('button')!.click();
}
const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

beforeEach(() => {
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(<View />));
});
afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  // The swallowed click is only the one right after the release.
  await new Promise((resolve) => setTimeout(resolve));
});

it('ist unter fünf Pixeln ein Klick', () => {
  press();
  pointer('pointermove', 104);
  release(104);
  expect(shown.follow).not.toHaveBeenCalled();
  expect(shown.drop).not.toHaveBeenCalled();
  expect(clicked).toHaveBeenCalledTimes(1);
});

it('legt ab fünf Pixeln ab und schluckt den Klick, auch wenn nur das Loslassen gemeldet wird', () => {
  press();
  release(160);
  expect(shown.follow).toHaveBeenCalledTimes(1);
  expect(shown.drop).toHaveBeenCalledTimes(1);
  expect(shown.clear).not.toHaveBeenCalled();
  expect(clicked).not.toHaveBeenCalled();

  pointer('pointermove', 200);
  expect(shown.follow).toHaveBeenCalledTimes(1);
});

it('bricht mit Esc ab, und das Loslassen danach ist weder Ablegen noch Klick', () => {
  press();
  pointer('pointermove', 160);
  escape();
  expect(shown.clear).toHaveBeenCalledTimes(1);
  pointer('pointermove', 180);
  release(180);
  expect(shown.follow).toHaveBeenCalledTimes(1);
  expect(shown.drop).not.toHaveBeenCalled();
  expect(clicked).not.toHaveBeenCalled();
});

it('zieht weiter, wenn Esc gerade nicht zählt', () => {
  press({ escape: () => false });
  escape();
  release(160);
  expect(shown.drop).toHaveBeenCalledTimes(1);
});

it.each(['pointercancel', 'blur'])('räumt bei %s auf und hört nicht weiter zu', (type) => {
  press();
  pointer('pointermove', 160);
  window.dispatchEvent(new Event(type));
  expect(shown.clear).toHaveBeenCalledTimes(1);
  pointer('pointermove', 180);
  pointer('pointerup', 180);
  expect(shown.follow).toHaveBeenCalledTimes(1);
  expect(shown.drop).not.toHaveBeenCalled();
});

it('beachtet nur den Zeiger, mit dem es begann', () => {
  press();
  pointer('pointermove', 160, 2);
  pointer('pointerup', 160, 2);
  expect(shown.follow).not.toHaveBeenCalled();
  release(160);
  expect(shown.drop).toHaveBeenCalledTimes(1);
});

it('legt nichts ab, wenn das Gezogene beim Loslassen nicht mehr da ist', () => {
  const drag = press({ follow: () => drag.abort() });
  release(160);
  expect(shown.clear).toHaveBeenCalledTimes(1);
  expect(shown.drop).not.toHaveBeenCalled();
  expect(clicked).toHaveBeenCalledTimes(1);
});

it('räumt auf, wenn ein neues Ziehen beginnt oder die Ansicht verschwindet', () => {
  press();
  pointer('pointermove', 160);
  press();
  expect(shown.clear).toHaveBeenCalledTimes(1);
  act(() => root.render(null));
  expect(shown.clear).toHaveBeenCalledTimes(2);
});
