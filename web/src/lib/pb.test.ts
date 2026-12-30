import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuardedAuthStore, pb } from '@/lib/pb';

/**
 * **Keine automatische Abbruchlogik** (Befund B-15-02, Arbeitsplan J-21).
 *
 * Belegt wird das Verhalten, nicht ein internes Feld des SDK: zwei gleichzeitig
 * gestartete Leseanfragen mit gleichem Pfad. Mit der Vorgabe des SDK bricht die
 * zweite die erste ab; hier muss jede ihr Ergebnis liefern. Der gestubbte
 * `fetch` verhaelt sich wie der echte — er antwortet erst nach Freigabe und
 * weist ein abgebrochenes Signal mit einem `AbortError` ab.
 */

interface Offen {
  signal: AbortSignal | null | undefined;
  freigeben: () => void;
}

function stubFetch(): Offen[] {
  const offen: Offen[] = [];
  vi.stubGlobal(
    'fetch',
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal;
        signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
        offen.push({
          signal,
          freigeben: () => {
            resolve(
              new Response(
                JSON.stringify({ page: 1, perPage: 1, totalItems: 0, totalPages: 0, items: [] }),
                { status: 200, headers: { 'content-type': 'application/json' } },
              ),
            );
          },
        });
      }),
  );
  return offen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pb: keine automatische Abbruchlogik', () => {
  it('zwei gleichzeitige Leseanfragen auf demselben Pfad: keine wird abgebrochen', async () => {
    const offen = stubFetch();

    const erste = pb.collection('tasks').getList(1, 1);
    const zweite = pb.collection('tasks').getList(1, 1);

    // Beide Anfragen sind unterwegs, bevor eine antwortet.
    await vi.waitFor(() => {
      expect(offen).toHaveLength(2);
    });
    expect(offen.map((eintrag) => eintrag.signal?.aborted ?? false)).toEqual([false, false]);

    for (const eintrag of offen) {
      eintrag.freigeben();
    }

    const [a, b] = await Promise.all([erste, zweite]);
    expect(a.items).toEqual([]);
    expect(b.items).toEqual([]);
    expect(offen.map((eintrag) => eintrag.signal?.aborted ?? false)).toEqual([false, false]);
  });
});

/**
 * WebKit gibt den ganzen Browserspeicher manchmal mitten im Betrieb leer zurück (gemessen in #105: 14 von 540
 * Durchläufen). Das ist keine Abmeldung.
 */
describe('Browserspeicher plötzlich leer', () => {
  const KEY = 'pocketbase_auth';
  const token = `${btoa('{}')}.${btoa('{"exp":4102444800}')}.x`;
  const record = { id: 'nutzer', collectionId: 'users', collectionName: 'users' };
  const otherTab = (key: string | null, newValue: string | null) =>
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  let store: GuardedAuthStore;

  beforeEach(() => {
    localStorage.clear();
    store = new GuardedAuthStore();
    store.save(token, record);
  });

  it('die Anmeldung bleibt und steht danach wieder im Speicher', () => {
    const changed = vi.fn();
    store.onChange(changed);
    localStorage.clear();
    expect(store.token).toBe(token);
    expect(store.record).toEqual(record);
    expect(store.isValid).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual({ token, record });
    expect(changed).not.toHaveBeenCalled();
  });

  it('gilt auch für eine Anmeldung, die schon beim Start im Speicher stand', () => {
    const restarted = new GuardedAuthStore();
    expect(restarted.token).toBe(token);
    localStorage.clear();
    expect(restarted.token).toBe(token);
  });

  it('Sign out bleibt endgültig', () => {
    store.clear();
    expect(store.token).toBe('');
    expect(store.record).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it.each([
    ['Sign out', KEY],
    ['gelöschter Speicher', null],
  ])('%s in einem anderen Tab gilt auch hier', (_, key) => {
    const seen: string[] = [];
    store.onChange((current) => seen.push(current));
    localStorage.clear();
    otherTab(key, null);
    expect(store.token).toBe('');
    if (key) expect(seen).toEqual(['']);
  });

  it('eine Erneuerung in einem anderen Tab gilt auch hier', () => {
    const newer = `${btoa('{}')}.${btoa('{"exp":4102444801}')}.y`;
    const value = JSON.stringify({ token: newer, record });
    localStorage.setItem(KEY, value);
    otherTab(KEY, value);
    localStorage.clear();
    expect(store.token).toBe(newer);
  });
});
