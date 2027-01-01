import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import { pb } from '@/lib/pb';

import { changeAddDraft } from './addDraft';
import { CaptureDialog } from './CaptureDialog';
import { returnToApp } from './iphoneApp';
import { noteDraftKey, type NoteDraft } from './noteDraft';
import { queryClient } from './queryClient';
import { showToast } from './toast';

/**
 * Rückkehr in die iPhone-App (Spec M7, User Stories 1 und 3): Eine neue Fassung erscheint sofort, aber ein
 * angefangener Text geht dabei nie verloren.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const page = (script: string, style = 'index-a.css') => `<!doctype html><html><head>
  <script type="module" crossorigin src="/assets/${script}"></script>
  <link rel="stylesheet" crossorigin href="/assets/${style}">
  </head><body><div id="root"></div></body></html>`;

const OPEN = page('index-a.js');
const NEWER = page('index-b.js');

const reload = vi.fn();
const refresh = vi.fn();
const server = vi.fn<typeof fetch>();

function serves(html: string): void {
  server.mockImplementation(() => Promise.resolve(new Response(html)));
}

async function comeBack(): Promise<string> {
  const result = returnToApp({ reload, refresh });
  await vi.runAllTimersAsync();
  return result;
}

function field(html: string): void {
  document.body.insertAdjacentHTML('beforeend', html);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', server);
  const open = new DOMParser().parseFromString(OPEN, 'text/html');
  document.head.innerHTML = open.head.innerHTML;
  document.body.innerHTML = open.body.innerHTML;
  serves(OPEN);
});

afterEach(() => {
  queryClient.clear();
  document.body.removeAttribute('inert');
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('neue Fassung', () => {
  it('bleibt bei derselben Fassung stehen', async () => {
    expect(await comeBack()).toBe('ready');
    expect(reload).not.toHaveBeenCalled();
  });

  it('lädt die neue Fassung', async () => {
    serves(NEWER);
    expect(await comeBack()).toBe('ready');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('erkennt auch eine Fassung, in der sich nur das Aussehen geändert hat', async () => {
    serves(page('index-a.js', 'index-b.css'));
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('fragt am Speicher des Geräts vorbei', async () => {
    await comeBack();
    expect(server).toHaveBeenCalledWith('/', expect.objectContaining({ cache: 'no-store' }));
  });

  it('hält eine fremde Seite nicht für eine neue Fassung', async () => {
    serves('<!doctype html><title>Wi-Fi login</title>');
    expect(await comeBack()).toBe('offline');
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('angefangener Text', () => {
  beforeEach(() => serves(NEWER));

  it.each([
    ['Titel beim Erfassen', '<input class="input" value="Angebot prü">'],
    ['Suche', '<input type="search" value="Angebot">'],
    ['Fortschrittseintrag', '<textarea>Mit Anna gesprochen</textarea>'],
    ['Passwort', '<input type="password" value="geheim">'],
  ])('im Feld verschiebt die neue Fassung: %s', async (_, html) => {
    field(html);
    expect(await comeBack()).toBe('ready');
    expect(reload).not.toHaveBeenCalled();
  });

  it('auch dann, wenn die Verbindung erst beim zweiten Versuch steht und inzwischen getippt wurde', async () => {
    server.mockRejectedValueOnce(new TypeError('offline'));
    const result = returnToApp({ reload, refresh });
    await vi.advanceTimersByTimeAsync(100);
    field('<input value="A">');
    await vi.runAllTimersAsync();
    expect(await result).toBe('ready');
    expect(reload).not.toHaveBeenCalled();
  });

  it('leere und angekreuzte Felder halten nichts auf', async () => {
    field('<input value="  "><input type="checkbox" value="on" checked><textarea></textarea>');
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('eine geöffnete, schon gespeicherte Note hält nichts auf', async () => {
    field('<div class="task-note-editor"><textarea>Längst gespeichert</textarea></div>');
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('eine nicht gespeicherte Note verschiebt sie, auch die einer anderen Task und auch geleert', async () => {
    const draft: NoteDraft = {
      text: '',
      base: 'Alt',
      unconfirmed: [''],
      phase: 'failed',
      failed: true,
    };
    queryClient.setQueryData(noteDraftKey('A'), draft);
    await comeBack();
    expect(reload).not.toHaveBeenCalled();

    // Gespeichert: noteDraft.ts lässt `null` stehen.
    queryClient.setQueryData(noteDraftKey('A'), null);
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ein Entwurf in einer gerade nicht gezeigten Liste verschiebt sie', async () => {
    const target = {
      draftKey: ['checklist-draft', 'A'],
      isListed: () => false,
      add: () => Promise.resolve(),
    };
    changeAddDraft(target, 'Kartons');
    await comeBack();
    expect(reload).not.toHaveBeenCalled();

    changeAddDraft(target, '');
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ein noch laufendes Speichern verschiebt sie', async () => {
    let answer: (response: Response) => void = () => undefined;
    server.mockImplementation((url) =>
      url === '/'
        ? Promise.resolve(new Response(NEWER))
        : new Promise<Response>((done) => (answer = done)),
    );
    const saving = pb.collection('tasks').create({ title: 'Angebot prüfen' });
    await comeBack();
    expect(reload).not.toHaveBeenCalled();

    answer(Response.json({}));
    await saving;
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('das Erneuern der Anmeldung, das bei jeder Rückkehr läuft, hält nichts auf', async () => {
    server.mockImplementation((url) =>
      url === '/' ? Promise.resolve(new Response(NEWER)) : new Promise<Response>(() => undefined),
    );
    void pb.collection('users').authRefresh();
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ein angebotenes Undo verschiebt sie: Gelöschtes gibt es sonst nirgends mehr', async () => {
    showToast({ kind: 'checklistItemDeleted', undo: () => undefined });
    const result = returnToApp({ reload, refresh });
    await vi.advanceTimersByTimeAsync(100);
    expect(await result).toBe('ready');
    expect(reload).not.toHaveBeenCalled();

    // Eine neuere Meldung ohne Undo nimmt es nicht weg (#138): Beide stehen übereinander.
    showToast({ kind: 'notSaved' });
    const again = returnToApp({ reload, refresh });
    await vi.advanceTimersByTimeAsync(100);
    expect(await again).toBe('ready');
    expect(reload).not.toHaveBeenCalled();

    // Ohne Undo ist eine Meldung nur eine Meldung.
    await vi.runAllTimersAsync();
    showToast({ kind: 'notSaved' });
    const last = returnToApp({ reload, refresh });
    await vi.advanceTimersByTimeAsync(100);
    await last;
    expect(reload).toHaveBeenCalledOnce();
  });

  describe('New task ist schon wieder zu (#138)', () => {
    let root: Root;
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
    const open = () =>
      act(() => root.render(createElement(CaptureDialog, { onClose: () => root.render(null) })));
    const escape = () =>
      act(() => {
        dialog()!
          .querySelector('input')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });

    beforeEach(() => {
      root = createRoot(document.body.appendChild(document.createElement('div')));
      return () => act(() => root.unmount());
    });

    it('ein stehen gebliebener Titel verschiebt sie, bis er verworfen ist', async () => {
      open();
      const input = dialog()!.querySelector('input')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          'Angebot prü',
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      escape();
      expect(dialog()).toBeNull();
      await comeBack();
      expect(reload).not.toHaveBeenCalled();

      open();
      act(() =>
        [...dialog()!.querySelectorAll('button')]
          .find(({ textContent }) => textContent === t.capture.cancel)!
          .click(),
      );
      expect(dialog()).toBeNull();
      await comeBack();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('ein leeres Feld hält nichts auf', async () => {
      open();
      escape();
      expect(dialog()).toBeNull();
      await comeBack();
      expect(reload).toHaveBeenCalledOnce();
    });
  });

  it('während die neue Fassung lädt, nimmt die alte Seite keinen Text mehr an', async () => {
    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
    expect(document.body.hasAttribute('inert')).toBe(true);
  });
});

describe('ohne Verbindung', () => {
  it('meldet es erst nach mehreren Versuchen', async () => {
    server.mockRejectedValue(new TypeError('offline'));
    expect(await comeBack()).toBe('offline');
    expect(server).toHaveBeenCalledTimes(3);
  });

  it('wertet eine Fehlermeldung des Servers nicht als Verbindung', async () => {
    server.mockImplementation(() => Promise.resolve(new Response(NEWER, { status: 502 })));
    expect(await comeBack()).toBe('offline');
    expect(reload).not.toHaveBeenCalled();
  });

  it('holt die Tasks nach, sobald die Verbindung wieder steht', async () => {
    await comeBack();
    refresh.mockClear();
    await comeBack();
    expect(refresh).not.toHaveBeenCalled();

    server.mockRejectedValue(new TypeError('offline'));
    await comeBack();
    serves(OPEN);
    expect(await comeBack()).toBe('ready');
    expect(refresh).toHaveBeenCalledOnce();
  });
});
