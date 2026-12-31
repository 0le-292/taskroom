import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';

import { chooseAccentColor } from './accentColor';
import { AppIconSetting } from './AppIconSetting';
import { ToastBar } from './ToastBar';

/**
 * App icon (Spec M8, Entscheidung 19): Es gilt, was iOS als gesetztes Symbol meldet. Ohne iPhone-App, die danach
 * fragen lässt, gibt es die Einstellung nicht.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function inIphoneApp(messageHandlers: object): void {
  vi.stubGlobal('webkit', { messageHandlers });
}

async function show(): Promise<void> {
  await act(async () => {
    root.render(
      <>
        <AppIconSetting />
        <ToastBar />
      </>,
    );
    await Promise.resolve();
  });
}

const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll<HTMLButtonElement>('.setting button')].find(
    ({ textContent }) => textContent === label,
  );
const chosen = (): string[] =>
  [...container.querySelectorAll('.setting [aria-pressed="true"]')].map(
    ({ textContent }) => textContent,
  );
const tap = (label: string) =>
  act(async () => {
    button(label)?.click();
    await Promise.resolve();
  });

it('fehlt im Browser', async () => {
  await show();
  expect(container.querySelector('.setting')).toBeNull();
});

it('fehlt in einer älteren iPhone-App, die nur die Anmeldung kennt', async () => {
  inIphoneApp({ session: { postMessage: vi.fn() } });
  await show();
  expect(container.querySelector('.setting')).toBeNull();
});

it.each([
  ['iOS lehnt die Frage ab', () => Promise.reject(new Error('unavailable'))],
  ['die App meldet ein Symbol, das diese Fassung nicht kennt', () => Promise.resolve('star')],
])('fehlt, wenn %s', async (_, postMessage) => {
  inIphoneApp({ appIcon: { postMessage } });
  await show();
  expect(container.querySelector('.setting')).toBeNull();
  expect(container.querySelector('.toast')).toBeNull();
});

it('zeigt, was iOS meldet, und nicht einen Wert im Browser', async () => {
  localStorage.setItem('taskroom.appIcon', 'lines');
  inIphoneApp({ appIcon: { postMessage: () => Promise.resolve('t') } });
  await show();
  expect(chosen()).toEqual([t.settings.appIcons.t]);
  localStorage.clear();
});

it('wechselt hin und zurück, sobald iOS es bestätigt', async () => {
  let icon = 'lines';
  const postMessage = vi.fn((wish: string) => Promise.resolve((icon = wish || icon)));
  inIphoneApp({ appIcon: { postMessage } });
  await show();
  expect(chosen()).toEqual([t.settings.appIcons.lines]);

  await tap(t.settings.appIcons.t);
  expect(postMessage).toHaveBeenLastCalledWith('t');
  expect(chosen()).toEqual([t.settings.appIcons.t]);

  await tap(t.settings.appIcons.lines);
  expect(chosen()).toEqual([t.settings.appIcons.lines]);
});

it('fragt iOS nicht noch einmal nach dem Symbol, das schon gesetzt ist', async () => {
  const postMessage = vi.fn(() => Promise.resolve('lines'));
  inIphoneApp({ appIcon: { postMessage } });
  await show();
  await tap(t.settings.appIcons.lines);
  expect(postMessage).toHaveBeenCalledOnce();
});

it('lässt die alte Wahl stehen und meldet es, wenn iOS den Wechsel ablehnt', async () => {
  inIphoneApp({
    appIcon: {
      postMessage: (wish: string) =>
        wish === '' ? Promise.resolve('lines') : Promise.reject(new Error('denied')),
    },
  });
  await show();
  await tap(t.settings.appIcons.t);
  expect(chosen()).toEqual([t.settings.appIcons.lines]);
  expect(container.querySelector('.toast')?.textContent).toContain(t.toast.appIconNotChanged);
});

it('zeigt beide Symbole in der Accent color, auch wenn sie sich gerade ändert', async () => {
  inIphoneApp({ appIcon: { postMessage: () => Promise.resolve('lines') } });
  const pictures = () =>
    [...container.querySelectorAll('.setting img')].map((img) => img.getAttribute('src') ?? '');
  await show();
  const rust = pictures();
  expect(new Set(rust).size).toBe(2);
  const choose = (accent: 'rust' | 'blue') =>
    act(async () => {
      chooseAccentColor(accent);
      await Promise.resolve();
    });
  await choose('blue');
  expect(pictures()).toHaveLength(2);
  expect(pictures().some((picture) => rust.includes(picture))).toBe(false);
  await choose('rust');
  expect(pictures()).toEqual(rust);
  localStorage.clear();
});

describe('App icon appearance', () => {
  const { appIconAppearances } = t.settings;
  const lines = { postMessage: () => Promise.resolve('lines') };
  const pictures = () =>
    [...container.querySelectorAll('.setting img')].map((img) => img.getAttribute('src') ?? '');

  it('fehlt in einer iPhone-App, die nur die Form wechseln kann', async () => {
    inIphoneApp({ appIcon: lines });
    await show();
    expect(container.querySelectorAll('.setting')).toHaveLength(1);
    expect(button(appIconAppearances.dark)).toBeUndefined();
  });

  it('wechselt hin und zurück, sobald iOS es bestätigt, und zeigt die Symbole dann dunkel', async () => {
    let appearance = 'automatic';
    const postMessage = vi.fn((wish: string) => Promise.resolve((appearance = wish || appearance)));
    inIphoneApp({ appIcon: lines, appIconAppearance: { postMessage } });
    await show();
    expect(chosen()).toEqual([t.settings.appIcons.lines, appIconAppearances.automatic]);
    const light = pictures();
    expect(light).toHaveLength(2);

    await tap(appIconAppearances.dark);
    expect(postMessage).toHaveBeenLastCalledWith('dark');
    expect(chosen()).toEqual([t.settings.appIcons.lines, appIconAppearances.dark]);
    expect(new Set([...light, ...pictures()]).size).toBe(4);

    await tap(appIconAppearances.automatic);
    expect(chosen()).toEqual([t.settings.appIcons.lines, appIconAppearances.automatic]);
    expect(pictures()).toEqual(light);
  });

  it('lässt die alte Wahl stehen und meldet es, wenn iOS den Wechsel ablehnt', async () => {
    const postMessage = (wish: string) =>
      wish === '' ? Promise.resolve('automatic') : Promise.reject(new Error('denied'));
    inIphoneApp({ appIcon: lines, appIconAppearance: { postMessage } });
    await show();
    await tap(appIconAppearances.dark);
    expect(chosen()).toEqual([t.settings.appIcons.lines, appIconAppearances.automatic]);
    expect(container.querySelector('.toast')?.textContent).toContain(t.toast.appIconNotChanged);
  });
});
