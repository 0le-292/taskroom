import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ProgressBar } from './ProgressBar';

// Vorgabe M8 (Issue #95): Balken statt Ring (Spec M8, Entscheidung 9; DESIGN.md 8.2).

function render(done: number, total: number, numberShown?: boolean): HTMLElement | null {
  const place = document.createElement('div');
  place.innerHTML = renderToStaticMarkup(
    <ProgressBar
      progress={{ done, total }}
      {...(numberShown === undefined ? {} : { numberShown })}
    />,
  );
  expect(place.childElementCount).toBeLessThanOrEqual(1);
  return place.firstElementChild as HTMLElement | null;
}

/** Die Abschnitte der Reihe nach: „x“ erledigt, „-“ offen. */
function parts(done: number, total: number): string {
  return Array.from(render(done, total)?.children ?? [], (part) =>
    part.hasAttribute('data-done') ? 'x' : '-',
  ).join('');
}

/** Wie viel Prozent ein durchgehender Balken füllt; 0 ohne gefüllten Teil. */
function filled(done: number, total: number): number {
  const bar = render(done, total);
  expect(bar?.children.length).toBeLessThanOrEqual(1);
  const part = bar?.firstElementChild as HTMLElement | null | undefined;
  if (!part) return 0;
  expect(part.hasAttribute('data-done')).toBe(true);
  expect(part.style.width).toMatch(/^[\d.]+%$/);
  return parseFloat(part.style.width);
}

describe('ProgressBar', () => {
  it('zeigt bis 8 Punkte je Punkt einen Abschnitt, die erledigten zuerst', () => {
    expect(parts(1, 1)).toBe('x');
    expect(parts(0, 3)).toBe('---');
    expect(parts(1, 3)).toBe('x--');
    expect(parts(4, 4)).toBe('xxxx');
    expect(parts(0, 8)).toBe('--------');
    expect(parts(7, 8)).toBe('xxxxxxx-');
    expect(parts(8, 8)).toBe('xxxxxxxx');
  });

  it('zeigt ab 9 Punkten einen durchgehenden Balken mit dem erledigten Anteil', () => {
    expect(render(0, 9)?.childElementCount).toBe(0);
    expect(filled(3, 12)).toBeCloseTo(25, 1);
    expect(filled(9, 14)).toBeCloseTo(64.29, 1);
    expect(filled(9, 9)).toBe(100);
    expect(filled(250, 250)).toBe(100);
  });

  it('sieht nie fertig aus, solange etwas offen ist', () => {
    expect(filled(199, 200)).toBeLessThan(100);
    expect(filled(1, 200)).toBeGreaterThan(0);
  });

  it('zeigt ohne Punkte nichts', () => {
    expect(render(0, 0)).toBeNull();
    expect(render(0, 0, true)).toBeNull();
  });

  it('sagt Vorleseprogrammen „2 of 4“, denn die Zahl steht nicht da', () => {
    for (const [done, total, label] of [
      [2, 4, '2 of 4'],
      [0, 9, '0 of 9'],
      [1000, 1200, '1.000 of 1.200'],
    ] as const) {
      const bar = render(done, total);
      expect(bar?.getAttribute('role')).toBe('img');
      expect(bar?.getAttribute('aria-label')).toBe(label);
      expect(bar?.hasAttribute('aria-hidden')).toBe(false);
      expect(bar?.textContent).toBe('');
    }
  });

  it('schweigt, wenn die Zahl daneben steht', () => {
    for (const total of [4, 12]) {
      const bar = render(2, total, true);
      expect(bar?.getAttribute('aria-hidden')).toBe('true');
      expect(bar?.hasAttribute('aria-label')).toBe(false);
    }
  });
});
