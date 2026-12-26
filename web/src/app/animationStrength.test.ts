import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyAnimationStrength,
  chooseAnimationStrength,
  readAnimationStrength,
} from './animationStrength';
import tokens from '../styles/tokens.css?raw';

const key = 'taskroom.animationStrength';
const shown = (): string | undefined => document.documentElement.dataset.animationStrength;

describe('Animation strength', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('gilt ohne oder mit ungültiger Wahl als Normal', () => {
    expect(readAnimationStrength()).toBe('normal');
    localStorage.setItem(key, 'off');
    expect(readAnimationStrength()).toBe('normal');
    applyAnimationStrength();
    expect(shown()).toBe('normal');
  });

  it('wirkt sofort und bleibt gespeichert', () => {
    chooseAnimationStrength('strong');
    expect(shown()).toBe('strong');
    expect(readAnimationStrength()).toBe('strong');
  });

  it('wirkt auch, wenn der Browser nichts speichern darf', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    chooseAnimationStrength('subtle');
    expect(shown()).toBe('subtle');
  });
});

it('erledigt eine Zeile in Normal in höchstens 0,6 Sekunden (DESIGN.md 5.1)', () => {
  const normal =
    /:root,\s*\[data-animation-strength='normal'\] \{([^}]*)\}/.exec(tokens)?.[1] ?? '';
  const ms = (name: string): number =>
    Number(new RegExp(`--duration-${name}: (\\d+)ms`).exec(normal)?.[1]);
  expect(ms('tick-hold') + ms('row-fade') + ms('row-collapse')).toBeLessThanOrEqual(600);
});
