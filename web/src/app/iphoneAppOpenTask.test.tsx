import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DialogShell } from '@/components/DialogShell';

import { installIphoneApp } from './iphoneApp';

/**
 * Tipp auf eine Task oder einen TEP im Widget, während in der App ein Fenster offen ist (Spec M7, User Stories 1 und
 * 13, Spec M9, Story 13): Die Task darf nicht dahinter verschwinden, und ein angefangener Text darf nicht verloren gehen.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const open = vi.fn<(id: string) => void>();
const openTeps = vi.fn<() => void>();
let root: Root;

function Page({ text }: { text: string }): React.JSX.Element {
  const [shown, setShown] = useState(true);
  return shown ? (
    <DialogShell title="New task" titleId="title" testid="dialog" onClose={() => setShown(false)}>
      <input defaultValue={text} />
      <input type="radio" value="work" defaultChecked />
    </DialogShell>
  ) : (
    <p>Inbox</p>
  );
}

/** Auch das, was React und der Browser erst danach erledigen. */
const settle = (step: () => void) =>
  act(() => {
    step();
    return Promise.resolve();
  });
/** Wie das Context sheet: Escape führt von der inneren Seite erst zurück. */
function Sheet(): React.JSX.Element | null {
  const [page, setPage] = useState(2);
  return page === 0 ? null : (
    <DialogShell
      title="Context"
      titleId="title"
      testid="dialog"
      onClose={() => setPage((current) => current - 1)}
    >
      {page === 2 ? <button type="button">Tomorrow</button> : <p>Details</p>}
    </DialogShell>
  );
}

const dialog = () => document.querySelector('[role="dialog"]');

const show = (text: string) => settle(() => root.render(<Page text={text} />));
const tap = (id: string) => settle(() => window.taskroomApp?.openTask(id));
const tapTep = () => settle(() => window.taskroomApp?.openTeps());
const close = () =>
  settle(() => {
    dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

beforeEach(() => {
  installIphoneApp({ refresh: () => undefined, openTask: open, openTeps });
  const page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
});

afterEach(async () => {
  await settle(() => root.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('Tipp im Widget', () => {
  it('öffnet die Task sofort, wenn kein Fenster offen ist', async () => {
    await tap('A');
    expect(open.mock.calls).toEqual([['A']]);
  });

  it('schließt ein Fenster ohne Text und öffnet dann die Task', async () => {
    await show('');
    await tap('A');
    expect(dialog()).toBeNull();
    expect(open.mock.calls).toEqual([['A']]);
  });

  it('schließt auch ein Fenster, in dem noch eine innere Seite offen ist', async () => {
    await settle(() => root.render(<Sheet />));
    await tap('A');
    expect(dialog()).toBeNull();
    expect(open.mock.calls).toEqual([['A']]);
  });

  it('lässt ein Fenster mit angefangenem Text stehen und öffnet die Task erst danach', async () => {
    await show('Angefangen');
    await tap('A');
    expect(dialog()?.querySelector('input')?.value).toBe('Angefangen');
    expect(open).not.toHaveBeenCalled();

    await close();
    expect(open.mock.calls).toEqual([['A']]);
  });

  it('nach zwei Tipps gilt nur der letzte', async () => {
    await show('Angefangen');
    await tap('A');
    await tap('B');
    await close();
    expect(open.mock.calls).toEqual([['B']]);
  });

  it('ein Tipp auf einen TEP öffnet die Ansicht TEPs', async () => {
    await tapTep();
    expect(openTeps).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });

  it('auch ein TEP wartet, bis ein angefangener Text gespeichert oder geschlossen ist', async () => {
    await show('Angefangen');
    await tapTep();
    expect(dialog()?.querySelector('input')?.value).toBe('Angefangen');
    expect(openTeps).not.toHaveBeenCalled();

    await close();
    expect(openTeps).toHaveBeenCalledOnce();
  });

  it('nach einem Tipp auf eine Task und einem auf einen TEP gilt nur der letzte', async () => {
    await show('Angefangen');
    await tap('A');
    await tapTep();
    await close();
    expect(openTeps).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });
});
