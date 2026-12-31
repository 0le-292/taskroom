import { describe, expect, it } from 'vitest';

import palette from '../../../ios/Shared/Palette.swift?raw';
import { accentBases, accentRoles, type ShownAppearance } from './colorRoles';
import tokens from './tokens.css?raw';

// Widget und Meldungen der iPhone-App zeichnet iOS, nicht der Browser. Ihre Farben stehen deshalb ein zweites Mal
// in Palette.swift und müssen dieselben sein wie im Web (DESIGN.md 9.1).

const looks: ShownAppearance[] = ['light', 'dark'];

/** `static let light = Surfaces(ink: 0x1F1F1F, …)` als `{ ink: '#1f1f1f', … }`. */
function swiftColors(name: string): Record<string, string> {
  const values = new RegExp(`static let ${name} = \\w+\\(([^)]*)\\)`).exec(palette)?.[1] ?? '';
  return Object.fromEntries(
    [...values.matchAll(/(\w+): 0x([0-9A-F]{6})/g)].map(([, role = '', hex = '']) => [
      role,
      `#${hex.toLowerCase()}`,
    ]),
  );
}

describe.each(looks)('Farben der iPhone-App, %s', (look) => {
  it('Flächen, Linien und Schrift wie in tokens.css', () => {
    const css = tokens.split(`[data-appearance='${look}']`)[1]?.split('}')[0] ?? '';
    const colors = swiftColors(look);
    expect(Object.keys(colors)).toHaveLength(8);
    for (const [role, hex] of Object.entries(colors)) {
      const name = role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      expect(css.toLowerCase()).toContain(`--${name}: ${hex};`);
    }
  });

  it.each(Object.keys(accentBases) as (keyof typeof accentBases)[])(
    'Akzentfarbe %s wie berechnet',
    (accent) => {
      const roles = accentRoles(accentBases[accent][look], look);
      const { accentSoft, accentText, onAccent } = roles;
      const expected = { accent: roles.accent, accentSoft, accentText, onAccent };
      const name = accent + (look === 'light' ? 'Light' : 'Dark');
      expect(swiftColors(name)).toEqual(
        Object.fromEntries(
          Object.entries(expected).map(([role, hex]) => [role, hex.toLowerCase()]),
        ),
      );
    },
  );
});
