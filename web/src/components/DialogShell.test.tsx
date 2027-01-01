import { act, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DialogShell } from '@/components/DialogShell';

/**
 * Die gemeinsame Popup-Huelle (Phase 17, D2c, N7).
 *
 * Geprueft werden die Anforderungen aus dem Auftrag an der Komponente selbst:
 * Portal an `document.body`, `role="dialog"` mit `aria-modal="true"` und
 * Beschriftung ueber den Titel, Fokus beim Oeffnen hinein, Fokusfalle, Escape
 * und Fokusrueckgabe an den Ausloeser. Am Ausgangsstand 822f581 gibt es die
 * Datei `DialogShell.tsx` nicht — jeder Fall scheitert dort (S7).
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let behaelter: HTMLDivElement;
let root: Root;

beforeEach(() => {
  behaelter = document.createElement('div');
  behaelter.id = 'app';
  document.body.appendChild(behaelter);
  root = createRoot(behaelter);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
});

/** Ausloeser plus Huelle mit zwei Knoepfen; der Zustand liegt beim Aufrufer. */
function Pruefling(): React.JSX.Element {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <button type="button" data-testid="ausloeser" onClick={() => setOffen(true)}>
        Oeffnen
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
          <button type="button" data-testid="letzter">
            Zwei
          </button>
        </DialogShell>
      )}
    </>
  );
}

function q(testid: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  if (el === null) {
    throw new Error(`nicht gefunden: ${testid}`);
  }
  return el;
}

function taste(ziel: HTMLElement, key: string, shiftKey = false): void {
  act(() => {
    ziel.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
  });
}

function oeffnen(): void {
  const ausloeser = q('ausloeser');
  ausloeser.focus();
  act(() => {
    ausloeser.click();
  });
}

describe('DialogShell', () => {
  it('haengt per Portal an document.body, nicht im Baum des Aufrufers', () => {
    act(() => {
      root.render(<Pruefling />);
    });
    oeffnen();
    const dialog = q('test-dialog');
    expect(behaelter.contains(dialog)).toBe(false);
    expect(dialog.parentElement?.parentElement).toBe(document.body);
  });

  it('traegt role="dialog", aria-modal="true" und die Beschriftung ueber den Titel', () => {
    act(() => {
      root.render(<Pruefling />);
    });
    oeffnen();
    const dialog = q('test-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('test-titel');
    expect(document.getElementById('test-titel')?.textContent).toBe('Testtitel');
  });

  it('setzt den Fokus beim Oeffnen in den Dialog', () => {
    act(() => {
      root.render(<Pruefling />);
    });
    oeffnen();
    expect(document.activeElement).toBe(q('erster'));
  });

  it('haelt den Fokus im Dialog: Tab vom letzten auf den ersten, Shift+Tab zurueck', () => {
    act(() => {
      root.render(<Pruefling />);
    });
    oeffnen();
    q('letzter').focus();
    taste(q('letzter'), 'Tab');
    expect(document.activeElement).toBe(q('erster'));
    taste(q('erster'), 'Tab', true);
    expect(document.activeElement).toBe(q('letzter'));
  });

  it('Escape schliesst, danach liegt der Fokus wieder auf dem Ausloeser', () => {
    act(() => {
      root.render(<Pruefling />);
    });
    oeffnen();
    taste(q('erster'), 'Escape');
    expect(document.querySelector('[data-testid="test-dialog"]')).toBeNull();
    expect(document.activeElement).toBe(q('ausloeser'));
  });

  it('ein Druck auf den Schleier schliesst, einer im Dialog nicht', () => {
    act(() => {
      root.render(<Pruefling />);
    });
    oeffnen();
    const dialog = q('test-dialog');
    act(() => {
      dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="test-dialog"]')).not.toBeNull();
    const schleier = dialog.parentElement;
    if (schleier === null) {
      throw new Error('kein Schleier');
    }
    act(() => {
      schleier.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="test-dialog"]')).toBeNull();
  });
});

describe('DialogShell unter StrictMode (Befund D2c2, J-32)', () => {
  it('Escape schliesst, danach liegt der Fokus wieder auf dem Ausloeser', () => {
    // Am alten Hook (Merken im Effekt) scheitert der Fall: StrictMode haengt die
    // Huelle ein zweites Mal ein, dann steht der Fokus schon im Dialog, und
    // `vorher` waere ein Knopf, der beim Schliessen nicht mehr existiert (S7).
    act(() => {
      root.render(
        <StrictMode>
          <Pruefling />
        </StrictMode>,
      );
    });
    oeffnen();
    expect(document.activeElement).toBe(q('erster'));
    taste(q('erster'), 'Escape');
    expect(document.querySelector('[data-testid="test-dialog"]')).toBeNull();
    expect(document.activeElement).toBe(q('ausloeser'));
  });
});

it('nimmt am Handy das Bild des geschlossenen Sheets weg, wenn gleich wieder eines aufgeht', async () => {
  const phone = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', () => phone);
  // jsdom has no animations: this one never ends.
  Object.assign(Element.prototype, {
    getAnimations: () => [{ finished: new Promise(() => undefined) } as unknown as Animation],
  });
  const show = (open: boolean) =>
    act(async () => {
      root.render(
        open ? (
          <DialogShell title="Move" titleId="move" testid="sheet" onClose={() => undefined}>
            <button type="button">A</button>
          </DialogShell>
        ) : null,
      );
      await Promise.resolve();
    });
  const pictures = () => document.querySelectorAll('.dialog-scrim[inert]');
  try {
    await show(true);
    await show(false);
    expect(pictures()).toHaveLength(1);
    await show(true);
    expect(pictures()).toHaveLength(0);
  } finally {
    Reflect.deleteProperty(Element.prototype, 'getAnimations');
    vi.unstubAllGlobals();
  }
});
