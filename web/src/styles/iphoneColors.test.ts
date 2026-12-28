import { expect, it } from 'vitest';

import palette from '../../../ios/Shared/Palette.swift?raw';
import tokens from './tokens.css?raw';

/** Die iPhone-App hat ihre eigene Farbdatei (Spec M7). Sie muss den Design-Werten des Web entsprechen. */
it('die Farben der iPhone-App sind die aus tokens.css', () => {
  const colors = [...palette.matchAll(/static let (\w+) = Color\(hex: 0x(\w{6})\)/g)];
  expect(colors.length).toBeGreaterThan(10);

  for (const [, name = '', hex = ''] of colors) {
    const token = `--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
    const value = new RegExp(`${token}: #(\\w{6});`).exec(tokens)?.[1];
    expect(`${token} ${hex.toLowerCase()}`).toBe(`${token} ${value}`);
  }
});
