import { expect, it } from 'vitest';

import palette from '../../../ios/Shared/Palette.swift?raw';

// M8.9 stellt die native App um und vergleicht wieder mit den Web-Farben.
it('die iPhone-App behält bis M8.9 ihre bisherigen Farben', () => {
  const colors = Object.fromEntries(
    [...palette.matchAll(/static let (\w+) = Color\(hex: 0x(\w{6})\)/g)].map(
      ([, name = '', hex = '']) => [name, hex.toUpperCase()] as const,
    ),
  );
  expect(colors).toEqual({
    surfaceSunken: '070707',
    surface: '0F0F0F',
    surfaceRaised: '191919',
    line: '252525',
    lineStrong: '3D3D3D',
    ink: 'E8E8E8',
    inkMuted: '929292',
    accent: '69A1E8',
    accentSoft: '132946',
    accentText: '8CBAF7',
    onAccent: '08121F',
    danger: 'DF7F78',
  });
});
