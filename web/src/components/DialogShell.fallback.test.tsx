import { act, StrictMode, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

/**
 * Das Rueckfallziel der Fokusrueckgabe (Phase 17, Z5-K, S15, B-17-22; J-36).
 *
 * WebKit und Safari am iPhone setzen beim Anklicken eines Knopfs keinen Fokus
 * darauf. jsdom verhaelt sich beim `click()` genauso: der Fokus bleibt, wo er
 * war. Damit ist (a) der Fall aus B-17-22.
 *
 * Gegenprobe nach S7 an 05d5957: (a) scheitert dort, (b) bis (e) nicht. Darum
 * prueft (d) „hoechstens einmal, unabhaengig von der Zahl der Einhaengevorgaenge“;
 * dass der Zuhoerer ueberhaupt wirkt, belegt (a).
 *
 * Das Modul wird je Fall frisch geladen (`vi.resetModules`), nachdem
 * `document.addEventListener` beobachtet wird — so zaehlt (d) jede Einrichtung.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Modul = typeof import('@/components/DialogShell');

let behaelter: HTMLDivElement;
let root: Root;
let anmeldungen: MockInstance<Document['addEventListener']>;
let modul: Modul;

beforeEach(async () => {
  anmeldungen = vi.spyOn(document, 'addEventListener');
  vi.resetModules();
  modul = await import('@/components/DialogShell');
  behaelter = document.createElement('div');
  document.body.appendChild(behaelter);
  root = createRoot(behaelter);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
  anmeldungen.mockRestore();
});

function q(testid: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  if (el === null) {
    throw new Error(`nicht gefunden: ${testid}`);
  }
  return el;
}

function taste(ziel: EventTarget, key: string): void {
  act(() => {
    ziel.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

function klick(el: HTMLElement): void {
  act(() => {
    el.click();
  });
}

/** Nimmt den Fokus von jedem Element. */
function fokusWeg(): void {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  expect(document.activeElement).toBe(document.body);
}

/**
 * Ausloeser, ein unbeteiligter Knopf und die Huelle. Taste `o` oeffnet die
 * Huelle ebenfalls (wie Taste C den Erfassen-Dialog). Im Dialog entfernt
 * `entfernen` den Ausloeser aus dem Dokument.
 */
function Pruefling({ m }: { m: Modul }): React.JSX.Element {
  const [offen, setOffen] = useState(false);
  const [mitAusloeser, setMitAusloeser] = useState(true);
  const { DialogShell } = m;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'o') {
        setOffen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      {mitAusloeser && (
        <button type="button" data-testid="ausloeser" onClick={() => setOffen(true)}>
          <span data-testid="ausloeser-innen">Oeffnen</span>
        </button>
      )}
      <button type="button" data-testid="anderer">
        Anderer
      </button>
      {offen && (
        <DialogShell
          title="Testtitel"
          titleId="test-titel"
          testid="test-dialog"
          onClose={() => setOffen(false)}
        >
          <button type="button" data-testid="erster">
            Eins
          </button>
          <button type="button" data-testid="entfernen" onClick={() => setMitAusloeser(false)}>
            Ausloeser entfernen
          </button>
        </DialogShell>
      )}
    </>
  );
}

function rendern(strict = false): void {
  act(() => {
    root.render(
      strict ? (
        <StrictMode>
          <Pruefling m={modul} />
        </StrictMode>
      ) : (
        <Pruefling m={modul} />
      ),
    );
  });
}

function offen(): boolean {
  return document.querySelector('[data-testid="test-dialog"]') !== null;
}

describe('Rueckfallziel der Fokusrueckgabe (S15)', () => {
  it('(a) Oeffnen per Klick ohne Fokus auf dem Ausloeser: nach Escape liegt der Fokus auf dem Ausloeser', () => {
    rendern();
    fokusWeg();
    klick(q('ausloeser'));
    expect(offen()).toBe(true);
    expect(document.activeElement).toBe(q('erster'));
    taste(q('erster'), 'Escape');
    expect(offen()).toBe(false);
    expect(document.activeElement).toBe(q('ausloeser'));
  });

  it('(a) Klick auf ein Kind des Ausloesers: Ziel ist der Knopf (closest), auch unter StrictMode', () => {
    rendern(true);
    fokusWeg();
    klick(q('ausloeser-innen'));
    expect(offen()).toBe(true);
    taste(q('erster'), 'Escape');
    expect(offen()).toBe(false);
    expect(document.activeElement).toBe(q('ausloeser'));
  });

  it('(b) Oeffnen per Tastendruck nach einem frueheren Klick: kein altes Klickziel, Fokus wie bisher', () => {
    rendern();
    klick(q('anderer'));
    fokusWeg();
    taste(document.body, 'o');
    expect(offen()).toBe(true);
    taste(q('erster'), 'Escape');
    expect(offen()).toBe(false);
    // Wie bisher: beim Oeffnen lag der Fokus nirgends — es gibt kein Ziel.
    expect(document.activeElement).toBe(document.body);
  });

  it('(c) Ausloeser vor dem Schliessen aus dem Dokument entfernt: keine Rueckgabe, kein Fehler', () => {
    rendern();
    fokusWeg();
    klick(q('ausloeser'));
    expect(offen()).toBe(true);
    klick(q('entfernen'));
    expect(document.querySelector('[data-testid="ausloeser"]')).toBeNull();
    q('erster').focus();
    expect(() => {
      taste(q('erster'), 'Escape');
    }).not.toThrow();
    expect(offen()).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it('(d) der Zuhoerer ist hoechstens einmal eingerichtet, unabhaengig von der Zahl der Einhaengevorgaenge', async () => {
    const zaehlen = (typ: string): number =>
      anmeldungen.mock.calls.filter((c) => c[0] === typ && c[2] === true).length;
    const klickNachLaden = zaehlen('click');
    const tasteNachLaden = zaehlen('keydown');
    expect(klickNachLaden).toBeLessThanOrEqual(1);
    expect(tasteNachLaden).toBeLessThanOrEqual(1);

    rendern();
    for (let i = 0; i < 3; i += 1) {
      fokusWeg();
      klick(q('ausloeser'));
      taste(q('erster'), 'Escape');
    }
    rendern(true);
    klick(q('ausloeser'));
    taste(q('erster'), 'Escape');

    // Erneut geladenes Modul (wie HMR): es findet die Einrichtung vor.
    vi.resetModules();
    await import('@/components/DialogShell');

    expect(zaehlen('click')).toBe(klickNachLaden);
    expect(zaehlen('keydown')).toBe(tasteNachLaden);
  });

  it('(e) StrictMode (J-32): Fokus auf dem Ausloeser beim Oeffnen, nach Escape wieder dort', () => {
    rendern(true);
    q('ausloeser').focus();
    klick(q('ausloeser'));
    expect(document.activeElement).toBe(q('erster'));
    taste(q('erster'), 'Escape');
    expect(offen()).toBe(false);
    expect(document.activeElement).toBe(q('ausloeser'));
  });
});
