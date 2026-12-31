import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accentColors, applyAccentColor, chooseAccentColor, readAccentColor } from './accentColor';
import { applyAppearance, appearances, chooseAppearance, readAppearance } from './appearance';
import {
  applyColorStrength,
  chooseColorStrength,
  colorStrengths,
  readColorStrength,
} from './colorStrength';

// Vorgabe M8 (Issue #95): Color strength, Appearance und Accent color (Spec M8, Entscheidungen 5, 10 und 11;
// DESIGN.md 2.1). Jede gilt je Gerät und steht als eigenes Attribut am html-Element, wie Animation strength.

const shown = (attribute: string): string | null =>
  document.documentElement.getAttribute(attribute);

/**
 * Ein Gerät, dessen Aussehen sich im Betrieb ändern lässt. Es ist für alle Tests dasselbe und schon vor dem Laden der
 * Module da: Ob die App einmal oder bei jeder Wahl nachfragt, ist ihre Sache.
 */
const device = vi.hoisted(() => {
  let dark = false;
  const lists: { query: string; target: EventTarget }[] = [];
  const matches = (query: string): boolean =>
    /prefers-color-scheme:\s*dark/.test(query)
      ? dark
      : /prefers-color-scheme:\s*light/.test(query) && !dark;
  window.matchMedia = (query) => {
    const target = new EventTarget();
    lists.push({ query, target });
    return Object.defineProperties(target, {
      media: { value: query },
      matches: { get: () => matches(query) },
    }) as MediaQueryList;
  };
  return {
    turn(next: 'light' | 'dark') {
      if ((next === 'dark') === dark) return;
      dark = next === 'dark';
      for (const { query, target } of lists) {
        if (!query.includes('prefers-color-scheme')) continue;
        target.dispatchEvent(
          Object.assign(new Event('change'), { matches: matches(query), media: query }),
        );
      }
    },
  };
});

beforeEach(() => {
  localStorage.clear();
  // Eine Wahl von `system` darf nicht in den nächsten Test hineinwirken.
  try {
    applyAppearance('light');
  } catch {
    // Noch nicht umgesetzt.
  }
  device.turn('light');
  for (const name of ['data-color-strength', 'data-appearance', 'data-accent-color']) {
    document.documentElement.removeAttribute(name);
  }
});

afterEach(() => vi.restoreAllMocks());

interface Setting {
  name: string;
  key: string;
  attribute: string;
  values: readonly string[];
  wanted: string[];
  preset: string;
  other: string;
  read: () => string;
  apply: () => void;
  choose: (value: never) => void;
}

const settings: Setting[] = [
  {
    name: 'Color strength',
    key: 'taskroom.colorStrength',
    attribute: 'data-color-strength',
    values: colorStrengths,
    wanted: ['subtle', 'normal', 'strong'],
    preset: 'normal',
    other: 'strong',
    read: readColorStrength,
    apply: applyColorStrength,
    choose: chooseColorStrength,
  },
  {
    name: 'Appearance',
    key: 'taskroom.appearance',
    attribute: 'data-appearance',
    values: appearances,
    wanted: ['light', 'dark', 'system'],
    preset: 'light',
    other: 'dark',
    read: readAppearance,
    apply: applyAppearance,
    choose: chooseAppearance,
  },
  {
    name: 'Accent color',
    key: 'taskroom.accentColor',
    attribute: 'data-accent-color',
    values: accentColors,
    wanted: ['rust', 'blue'],
    preset: 'rust',
    other: 'blue',
    read: readAccentColor,
    apply: applyAccentColor,
    choose: chooseAccentColor,
  },
];

describe.each(settings)('$name', (setting) => {
  const { key, attribute, preset, other, read, apply } = setting;
  const choose = (value: string): void => setting.choose(value as never);

  it('bietet die Werte in der Reihenfolge der Settings', () => {
    expect(setting.values).toEqual(setting.wanted);
  });

  it('gilt ohne Wahl als Vorgabe', () => {
    expect(read()).toBe(preset);
    apply();
    expect(shown(attribute)).toBe(preset);
  });

  it.each(['', 'off', 'STRONG', 'graphite', 'toString', '{"value":"dark"}'])(
    'gilt bei „%s“ im Speicher als Vorgabe',
    (saved) => {
      localStorage.setItem(key, saved);
      expect(read()).toBe(preset);
      apply();
      expect(shown(attribute)).toBe(preset);
    },
  );

  it('wirkt sofort und gilt nach dem Neuladen weiter', () => {
    choose(other);
    expect(shown(attribute)).toBe(other);
    expect(localStorage.getItem(key)).toBe(other);

    document.documentElement.removeAttribute(attribute);
    expect(read()).toBe(other);
    apply();
    expect(shown(attribute)).toBe(other);
  });

  it('lässt sich auf die Vorgabe zurückstellen', () => {
    choose(other);
    choose(preset);
    expect(shown(attribute)).toBe(preset);
    expect(read()).toBe(preset);
  });

  it('ändert keine andere Einstellung', () => {
    for (const each of settings) each.apply();
    localStorage.setItem('taskroom.animationStrength', 'subtle');
    choose(other);
    for (const each of settings) {
      if (each.key === key) continue;
      expect(shown(each.attribute)).toBe(each.preset);
      expect(each.read()).toBe(each.preset);
    }
    expect(localStorage.getItem('taskroom.animationStrength')).toBe('subtle');
  });

  it('wirkt auch, wenn der Browser den Speicher sperrt', () => {
    const locked = (): never => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(locked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(locked);
    expect(read()).toBe(preset);
    apply();
    expect(shown(attribute)).toBe(preset);
    choose(other);
    expect(shown(attribute)).toBe(other);
  });
});

describe('Appearance „System“', () => {
  it('zeigt das Aussehen des Geräts und merkt sich „System“', () => {
    device.turn('dark');
    chooseAppearance('system');
    expect(shown('data-appearance')).toBe('dark');
    expect(readAppearance()).toBe('system');
  });

  it('folgt dem Gerät auch im Betrieb, hin und zurück', () => {
    chooseAppearance('system');
    expect(shown('data-appearance')).toBe('light');
    device.turn('dark');
    expect(shown('data-appearance')).toBe('dark');
    device.turn('light');
    expect(shown('data-appearance')).toBe('light');
    expect(readAppearance()).toBe('system');
  });

  it('folgt dem Gerät auch, wenn die Wahl schon beim Start gespeichert war', () => {
    device.turn('dark');
    localStorage.setItem('taskroom.appearance', 'system');
    applyAppearance();
    expect(shown('data-appearance')).toBe('dark');
    device.turn('light');
    expect(shown('data-appearance')).toBe('light');
  });

  it('folgt ihm nicht mehr, sobald hell oder dunkel gewählt ist', () => {
    chooseAppearance('system');
    chooseAppearance('light');
    device.turn('dark');
    expect(shown('data-appearance')).toBe('light');

    chooseAppearance('system');
    expect(shown('data-appearance')).toBe('dark');
    chooseAppearance('dark');
    device.turn('light');
    expect(shown('data-appearance')).toBe('dark');
  });

  it('folgt ihm auch bei gesperrtem Speicher', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    chooseAppearance('system');
    device.turn('dark');
    expect(shown('data-appearance')).toBe('dark');
  });
});

it('ohne Wahl bleibt Taskroom hell, auch auf einem dunklen Gerät', () => {
  applyAppearance();
  device.turn('dark');
  expect(shown('data-appearance')).toBe('light');
});
