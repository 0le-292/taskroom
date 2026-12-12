import { afterEach, describe, expect, it, vi } from 'vitest';

import { pb } from '@/lib/pb';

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
