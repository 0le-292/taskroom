import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { playMotion, useLeaveMotion, useToggleMotion } from './motion';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let finish: () => void;
/** jsdom has no animations: `running` stands for one the stylesheet would start. */
function animate(running: boolean): void {
  const finished = new Promise<void>((resolve) => (finish = resolve));
  Object.assign(Element.prototype, {
    getAnimations: () => (running ? [{ finished } as unknown as Animation] : []),
  });
}

let root: Root;
let host: HTMLElement;
/** `null` closes the panel; the picture of it follows right after. */
async function show(content: React.ReactNode): Promise<void> {
  act(() => root.render(content));
  await Promise.resolve();
}
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
});

it('meldet das Ende erst nach der Bewegung und räumt auf', async () => {
  animate(true);
  const done = vi.fn((clear: () => void) => clear());
  playMotion(host, 'entering', done);
  expect(host.dataset.motion).toBe('entering');
  expect(done).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(host.dataset.motion).toBeUndefined();
});

it('ist ohne Bewegung sofort fertig', () => {
  animate(false);
  const done = vi.fn();
  playMotion(host, 'entering', done);
  expect(done).toHaveBeenCalledOnce();
});

it('meldet nach dem Abbrechen nichts mehr', async () => {
  animate(true);
  const done = vi.fn();
  playMotion(host, 'entering', done)();
  expect(host.dataset.motion).toBeUndefined();
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
});

function Panel({ name }: { name: string }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useLeaveMotion(ref);
  return (
    <div ref={ref} className="panel" role="dialog" data-testid="panel">
      <button id="inside" type="button" aria-label="Close">
        {name}
      </button>
    </div>
  );
}
const panels = (): Element[] => [...host.querySelectorAll('.panel')];

it('lässt Geschlossenes nur als unbedienbares Bild ausblenden', async () => {
  animate(true);
  act(() => root.render(<Panel name="A" />));
  await show(null);
  const [left] = panels();
  expect(left?.hasAttribute('inert')).toBe(true);
  expect(left?.getAttribute('aria-hidden')).toBe('true');
  expect(host.querySelector('[role], [id], [data-testid], [aria-label]')).toBeNull();
  finish();
  await vi.waitFor(() => expect(panels()).toHaveLength(0));
});

it('entfernt Geschlossenes ohne Bewegung sofort', async () => {
  animate(false);
  act(() => root.render(<Panel name="A" />));
  await show(null);
  expect(panels()).toHaveLength(0);
});

it('zeigt beim Ersetzen nur das Neue', async () => {
  animate(true);
  act(() => root.render(<Panel key="a" name="A" />));
  await show(<Panel key="b" name="B" />);
  expect(panels().map((panel) => panel.textContent)).toEqual(['B']);
});

it('nimmt das Bild weg, wenn dasselbe gleich wieder aufgeht', async () => {
  animate(true);
  // Inside an element: React empties the root itself.
  await show(<section>{<Panel name="A" />}</section>);
  await show(<section>{null}</section>);
  expect(panels()).toHaveLength(1);
  await show(<section>{<Panel name="B" />}</section>);
  expect(panels().map((panel) => panel.textContent)).toEqual(['B']);
});

function Toggle({ on, isOwn }: { on: boolean; isOwn: () => boolean }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const ask = useToggleMotion(ref, on, { on: 'popped' }, isOwn);
  return <button ref={ref} type="button" onClick={ask} />;
}

it('bewegt einen Umschalter nur nach dem eigenen Druck', async () => {
  animate(true);
  let own = true;
  const toggle = (on: boolean) => show(<Toggle on={on} isOwn={() => own} />);
  await toggle(false);
  const button = host.querySelector('button')!;
  const expectMotion = () => button.click();

  await toggle(true);
  expect(button.dataset.motion).toBeUndefined();
  await toggle(false);

  expectMotion();
  await toggle(true);
  expect(button.dataset.motion).toBe('popped');
  await toggle(false);

  // The own change failed; the next one comes from another device.
  expectMotion();
  own = false;
  await toggle(true);
  expect(button.dataset.motion).toBeUndefined();
});
