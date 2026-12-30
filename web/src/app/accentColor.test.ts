import { afterEach, beforeEach, expect, it } from 'vitest';

import { accentColors, applyAccentColor, chooseAccentColor } from './accentColor';
import page from '../../index.html?raw';

// Das Symbol im Browser-Tab folgt der Accent color (DESIGN.md 6, Nutzer 30.12.2026).

const files = Object.keys(import.meta.glob('../../public/*.png'));
const icon = () => document.head.querySelector('link[rel="icon"]')?.getAttribute('href');

beforeEach(() => {
  // Dieselbe Zeile wie in der echten Seite, damit ein anderer Aufbau dort auffällt.
  document.head.innerHTML = /<link rel="icon"[^>]*>/.exec(page)?.[0] ?? '';
});
afterEach(() => {
  document.head.innerHTML = '';
  localStorage.clear();
});

it('ist ohne Wahl rostrot', () => {
  applyAccentColor();
  expect(icon()).toBe('/icon-192.png');
});

it('wechselt sofort mit der Wahl und wieder zurück', () => {
  chooseAccentColor('blue');
  expect(icon()).toBe('/icon-192-blue.png');
  chooseAccentColor('rust');
  expect(icon()).toBe('/icon-192.png');
});

it('gilt nach dem Neuladen weiter', () => {
  localStorage.setItem('taskroom.accentColor', 'blue');
  applyAccentColor();
  expect(icon()).toBe('/icon-192-blue.png');
});

it.each(accentColors)('gibt es für %s wirklich', (accent) => {
  chooseAccentColor(accent);
  expect(files).toContain(`../../public${icon()}`);
});
