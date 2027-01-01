import { describe, expect, it } from 'vitest';

import { PROJECT_COLORS } from '@/lib/tasks';

import { projectBases, projectRoles } from './colorRoles';
import tokens from './tokens.css?raw';

// Text on the bars of the timeline stays readable for every project color (DESIGN.md 2.5 and 8.8). The mixing is
// worked out here again, as `color-mix(in srgb, …)` does it.

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const mix = (a: Rgb, b: Rgb, share: number) =>
  a.map((value, index) => value * share + b[index]! * (1 - share)) as Rgb;
function luminance(color: Rgb): number {
  const [r, g, b] = color.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe.each(['light', 'dark'] as const)('%s', (look) => {
  const block = tokens.slice(tokens.indexOf(`:root[data-appearance='${look}'] {`)).split('}')[0]!;
  const value = (name: string) => new RegExp(`--${name}: ([^;]+);`).exec(block)?.[1] ?? '';
  const color = (name: string) => rgb(value(name));
  const mixes = ['mix-bar-strong', 'mix-bar-text-strong', 'mix-bar-text-light'];

  it.each([...PROJECT_COLORS, 'subtle' as const])('%s', (name) => {
    const base =
      name === 'subtle'
        ? color('ink-muted')
        : rgb(projectRoles(projectBases[name][look], look).bar);
    for (const share of mixes) {
      const bar = mix(base, color('surface'), parseFloat(value(share)) / 100);
      expect(contrast(color('ink'), bar), share).toBeGreaterThanOrEqual(4.5);
    }
  });
});
