import tokens from './tokens.css?raw';
import { describe, expect, it } from 'vitest';

import {
  accentBases,
  accentRoles,
  projectBases,
  projectRoles,
  type AccentRoles,
  type ShownAppearance,
  type ProjectRoles,
} from './colorRoles';

// Vorgabe M8 (Issue #95): Aus einer Grundfarbe entstehen alle Rollen, lesbar bei jeder Farbe (DESIGN.md 2.3 bis 2.5).
//
// Gemessen wird im Farbraum OKLCH (Helligkeit, Buntheit, Farbton) und mit dem Kontrast der WCAG. Beides rechnet
// dieser Test selbst nach, unabhängig von der App.

const looks: ShownAppearance[] = ['light', 'dark'];

/** Flächen und Schriften ohne Farbe, DESIGN.md 2.2. */
const neutral = {
  light: {
    surface: '#FFFFFF',
    raised: '#FFFFFF',
    hover: '#F7F5F3',
    active: '#F1EFEC',
    pressed: '#E8E5E1',
    ink: '#1F1F1F',
    inkSecondary: '#575757',
    inkMuted: '#686868',
  },
  dark: {
    surface: '#161616',
    raised: '#212121',
    hover: '#1E1D1C',
    active: '#2A2927',
    pressed: '#353331',
    ink: '#EEEDEB',
    inkSecondary: '#B9B6B2',
    inkMuted: '#A09D99',
  },
};

/** Worauf Schrift steht. */
const textSurfaces = (look: ShownAppearance): string[] => {
  const { surface, raised, hover, active, pressed } = neutral[look];
  return [surface, raised, hover, active, pressed];
};
/** Worauf Balken, Ringe, Ränder und Sterne stehen. Der kurze Moment des Drückens zählt nicht. */
const graphicSurfaces = (look: ShownAppearance): string[] => textSurfaces(look).slice(0, 4);

const TEXT = 4.5;
const GRAPHIC = 3;

// --- Farbrechnung -----------------------------------------------------------------------------------------------

type Triple = [number, number, number];

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number): number =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

function linearRgb(hex: string): Triple {
  const channel = (at: number): number => toLinear(parseInt(hex.slice(at, at + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
}

function luminance(hex: string): number {
  const [r, g, b] = linearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

function oklab(hex: string): Triple {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklch(hex: string): { lightness: number; chroma: number; hue: number } {
  const [lightness, a, b] = oklab(hex);
  return {
    lightness,
    chroma: Math.hypot(a, b),
    hue: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
  };
}

/** Abstand zweier Farben. Ab etwa 0,02 sieht man zwischen zwei Flächen nebeneinander einen Unterschied. */
function distance(one: string, other: string): number {
  const [l1, a1, b1] = oklab(one);
  const [l2, a2, b2] = oklab(other);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** Abstand zweier Farbtöne in Grad, 0 bis 180. */
const hueDistance = (one: number, other: number): number =>
  Math.abs(((one - other + 540) % 360) - 180);

/** Die Farbe als `#RRGGBB`, oder `null`, wenn kein Bildschirm sie zeigen kann. */
function fromOklch(lightness: number, chroma: number, hue: number): string | null {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  if (channels.some((c) => c < 0 || c > 1)) return null;
  const hex = channels.map((c) =>
    Math.round(fromLinear(c) * 255)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${hex.join('')}`;
}

it('die Farbrechnung dieses Tests stimmt mit bekannten Werten überein', () => {
  expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  expect(contrast('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  const red = oklch('#FF0000');
  expect(red.lightness).toBeCloseTo(0.628, 3);
  expect(red.chroma).toBeCloseTo(0.2577, 3);
  expect(red.hue).toBeCloseTo(29.23, 1);
  expect(fromOklch(0.628, 0.2, 29.23)).not.toBeNull();
  expect(fromOklch(0.628, 0.3, 29.23)).toBeNull();
  expect(oklch(fromOklch(0.6, 0.1, 200) ?? '').hue).toBeCloseTo(200, -0.5);
  expect(hueDistance(350, 10)).toBe(20);
});

// --- Grundfarben für die Prüfung --------------------------------------------------------------------------------

/** Alle Farbtöne, sehr hell bis sehr dunkel, fast grau bis kräftig, dazu die Ecken des Farbraums. */
const manyBases: string[] = [
  ...['#000000', '#FFFFFF', '#010101', '#FEFEFE', '#808080', '#767676', '#333333', '#CCCCCC'],
  ...['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#00FFFF', '#FF00FF', '#000040', '#777777'],
  // Bei 0,57 ist Weiß darauf gerade nicht mehr lesbar und ein getöntes Dunkel noch nicht.
  ...[0.05, 0.2, 0.35, 0.5, 0.57, 0.65, 0.8, 0.95].flatMap((lightness) =>
    [0.008, 0.05, 0.1, 0.2, 0.3].flatMap((chroma) =>
      Array.from({ length: 24 }, (_, step) => fromOklch(lightness, chroma, step * 15)).filter(
        (color) => color !== null,
      ),
    ),
  ),
];

it('prüft wirklich viele verschiedene Grundfarben', () => {
  expect(new Set(manyBases).size).toBeGreaterThan(300);
});

/** Sammelt alle Verstöße, damit ein Fehlschlag die Farben nennt. */
function violations(
  check: (base: string, look: ShownAppearance, report: (what: string) => void) => void,
) {
  const found: string[] = [];
  for (const look of looks) {
    for (const base of manyBases) {
      check(base, look, (what) => found.push(`${look} ${base}: ${what}`));
    }
  }
  return found.slice(0, 10);
}

function requireContrast(
  report: (what: string) => void,
  name: string,
  color: string,
  surfaces: string[],
  minimum: number,
): void {
  for (const surface of surfaces) {
    const value = contrast(color, surface);
    if (value < minimum) report(`${name} ${color} auf ${surface} nur ${value.toFixed(2)}`);
  }
}

/** Die ungünstigste aller Project-Flächen: hell die dunkelste, dunkel die hellste. */
function hardestProjectSurface(look: ShownAppearance): string {
  const surfaces = manyBases.map((base) => projectRoles(base, look).surface);
  surfaces.sort((a, b) => luminance(a) - luminance(b));
  return (look === 'light' ? surfaces[0] : surfaces.at(-1)) ?? '';
}

// --- Die mitgelieferten Farben ----------------------------------------------------------------------------------

/** Balken und Akzent sind die Grundfarbe selbst; nur die Lesbarkeit darf sie um ein Weniges verschieben. */
const SAME = 0.01;
/** Flächen: unter der Schwelle, ab der man nebeneinander etwas sieht. */
const SURFACE = 0.02;
/** Dünne Schrift und kleine Symbole: Hier fällt erst ein größerer Abstand auf. */
const LETTERS = 0.04;

describe('mitgelieferte Farben sehen aus wie abgenommen', () => {
  // DESIGN.md 2.4: Fläche, Schrift, Balken.
  const projects: [keyof typeof projectBases, ShownAppearance, ProjectRoles][] = [
    ['blue', 'light', { surface: '#E3EAFB', text: '#254FAE', bar: '#2F62D3' }],
    ['blue', 'dark', { surface: '#222D47', text: '#AEC5FA', bar: '#6F98F2' }],
    ['violet', 'light', { surface: '#EFE7FD', text: '#6A3DBC', bar: '#7F50D2' }],
    ['violet', 'dark', { surface: '#2F2845', text: '#D0BBF9', bar: '#A680EC' }],
    ['teal', 'light', { surface: '#E7F4FD', text: '#1B6795', bar: '#3591D0' }],
    ['teal', 'dark', { surface: '#1C3341', text: '#A0D3F2', bar: '#5FB1E2' }],
    ['green', 'light', { surface: '#DFF6E8', text: '#1A7045', bar: '#269C5F' }],
    ['green', 'dark', { surface: '#1C3729', text: '#98E0B6', bar: '#3DB978' }],
    ['lime', 'light', { surface: '#EAF8E3', text: '#43711C', bar: '#5F9B39' }],
    ['lime', 'dark', { surface: '#293822', text: '#BBE19D', bar: '#87C760' }],
    ['amber', 'light', { surface: '#FBF4DA', text: '#785A00', bar: '#A9870F' }],
    ['amber', 'dark', { surface: '#38311A', text: '#E8CC6C', bar: '#D3A913' }],
    ['orange', 'light', { surface: '#FCEBDC', text: '#97490C', bar: '#C8711D' }],
    ['orange', 'dark', { surface: '#402C1C', text: '#F5BC88', bar: '#E28D3D' }],
    ['rose', 'light', { surface: '#FBE6EF', text: '#A53465', bar: '#CB4682' }],
    ['rose', 'dark', { surface: '#3E2531', text: '#F4AECA', bar: '#DD6099' }],
  ];

  it('acht Project-Farben unter ihren gespeicherten Namen', () => {
    expect(Object.keys(projectBases).sort()).toEqual(
      ['amber', 'blue', 'green', 'lime', 'orange', 'rose', 'teal', 'violet'].sort(),
    );
  });

  it.each(projects)('Project-Farbe %s, %s', (name, look, wanted) => {
    const roles = projectRoles(projectBases[name][look], look);
    expect(distance(roles.surface, wanted.surface)).toBeLessThanOrEqual(SURFACE);
    expect(distance(roles.text, wanted.text)).toBeLessThanOrEqual(LETTERS);
    expect(distance(roles.bar, wanted.bar)).toBeLessThanOrEqual(SAME);
  });

  // DESIGN.md 2.3. Überfahren und gedrückt stehen dort nicht als Farbe.
  type Listed = Pick<AccentRoles, 'accent' | 'accentSoft' | 'accentText' | 'onAccent'>;
  const accents: [keyof typeof accentBases, ShownAppearance, Listed][] = [
    [
      'rust',
      'light',
      { accent: '#B4522B', accentSoft: '#F6E7DF', accentText: '#9A421F', onAccent: '#FFFFFF' },
    ],
    [
      'rust',
      'dark',
      { accent: '#DD7E53', accentSoft: '#3A2820', accentText: '#F0A57F', onAccent: '#1D0F08' },
    ],
    [
      'blue',
      'light',
      { accent: '#2A5FCB', accentSoft: '#E3EAFB', accentText: '#254FAE', onAccent: '#FFFFFF' },
    ],
    [
      'blue',
      'dark',
      { accent: '#82A8F5', accentSoft: '#222E48', accentText: '#A9C3FA', onAccent: '#0B1730' },
    ],
  ];

  it.each(accents)('Akzentfarbe %s, %s', (name, look, wanted) => {
    const roles = accentRoles(accentBases[name][look], look);
    expect(distance(roles.accent, wanted.accent)).toBeLessThanOrEqual(SAME);
    expect(distance(roles.accentSoft, wanted.accentSoft)).toBeLessThanOrEqual(SURFACE);
    expect(distance(roles.accentText, wanted.accentText)).toBeLessThanOrEqual(LETTERS);
    expect(distance(roles.onAccent, wanted.onAccent)).toBeLessThanOrEqual(LETTERS);
  });

  it('eine kaum andere Grundfarbe sieht kaum anders aus: Es wird gerechnet, nicht nachgeschlagen', () => {
    // Ein Schritt im Blauanteil, mit bloßem Auge nicht zu sehen.
    const next = (hex: string): string => {
      const blue = parseInt(hex.slice(5), 16);
      return hex.slice(0, 5) + (blue + (blue < 255 ? 1 : -1)).toString(16).padStart(2, '0');
    };
    const far: string[] = [];
    const compare = (name: string, one: object, other: object): void => {
      for (const [role, color] of Object.entries(one) as [string, string][]) {
        const gap = distance(color, (other as Record<string, string>)[role] ?? '');
        if (!(gap <= SAME)) far.push(`${name} ${role}: ${gap}`);
      }
    };
    for (const look of looks) {
      for (const [name, bases] of Object.entries(projectBases)) {
        const base = bases[look];
        compare(`${name} ${look}`, projectRoles(base, look), projectRoles(next(base), look));
      }
      for (const [name, bases] of Object.entries(accentBases)) {
        const base = bases[look];
        compare(`${name} ${look}`, accentRoles(base, look), accentRoles(next(base), look));
      }
    }
    expect(far).toEqual([]);
  });
});

// --- Jede andere Farbe ------------------------------------------------------------------------------------------

describe('jede Grundfarbe ergibt lesbare Rollen (DESIGN.md 2.5)', () => {
  it('alle Rollen sind Farben der Form #RRGGBB', () => {
    expect(
      violations((base, look, report) => {
        const roles = { ...projectRoles(base, look), ...accentRoles(base, look) };
        for (const [role, color] of Object.entries(roles)) {
          if (!/^#[0-9a-f]{6}$/i.test(color)) report(`${role} ist „${color}“`);
        }
      }),
    ).toEqual([]);
  });

  it('Project-Farbe: Schrift 4,5 zu 1, Balken 3 zu 1 auf jeder Fläche, auf der sie stehen', () => {
    expect(
      violations((base, look, report) => {
        const { surface, text, bar } = projectRoles(base, look);
        requireContrast(report, 'text', text, [surface, ...textSurfaces(look)], TEXT);
        requireContrast(report, 'bar', bar, [surface, ...graphicSurfaces(look)], GRAPHIC);
      }),
    ).toEqual([]);
  });

  it('Titel, Datum und leere Sterne bleiben auf jeder Project-Fläche lesbar', () => {
    expect(
      violations((base, look, report) => {
        const { surface } = projectRoles(base, look);
        const { ink, inkSecondary, inkMuted } = neutral[look];
        requireContrast(report, '--ink', ink, [surface], TEXT);
        requireContrast(report, '--ink-secondary', inkSecondary, [surface], TEXT);
        requireContrast(report, '--ink-muted', inkMuted, [surface], GRAPHIC);
      }),
    ).toEqual([]);
  });

  it('Akzentfarbe: Schrift 4,5 zu 1, Stern, Haken und Fokus 3 zu 1, auch auf jeder Project-Fläche', () => {
    const project = { light: hardestProjectSurface('light'), dark: hardestProjectSurface('dark') };
    expect(
      violations((base, look, report) => {
        const roles = accentRoles(base, look);
        const { accent, accentSoft, accentSoftPressed, accentText } = roles;
        requireContrast(
          report,
          'accentText',
          accentText,
          [accentSoft, accentSoftPressed, project[look], ...textSurfaces(look)],
          TEXT,
        );
        requireContrast(
          report,
          'accent',
          accent,
          [accentSoft, project[look], ...graphicSurfaces(look)],
          GRAPHIC,
        );
        const { ink, inkSecondary } = neutral[look];
        requireContrast(report, '--ink', ink, [accentSoft, accentSoftPressed], TEXT);
        requireContrast(report, '--ink-secondary', inkSecondary, [accentSoft], TEXT);
      }),
    ).toEqual([]);
  });

  it('der Hauptknopf bleibt lesbar, auch überfahren und gedrückt, und zeigt beides', () => {
    expect(
      violations((base, look, report) => {
        const roles = accentRoles(base, look);
        const { accent, accentHover, accentPressed, accentSoft, accentSoftPressed, onAccent } =
          roles;
        requireContrast(report, 'onAccent', onAccent, [accent, accentHover, accentPressed], TEXT);
        const visible = (name: string, one: string, other: string): void => {
          if (distance(one, other) < 0.02) report(`${name} nicht zu sehen: ${one} und ${other}`);
        };
        visible('überfahren', accent, accentHover);
        visible('gedrückt', accent, accentPressed);
        visible('gedrückt nach überfahren', accentHover, accentPressed);
        visible('Gewähltes gedrückt', accentSoft, accentSoftPressed);
      }),
    ).toEqual([]);
  });
});

describe('die gewählte Farbe bleibt erkennbar', () => {
  // Spielraum für das Runden und dafür, wie genau die App ihre ungünstigste Fläche kennt.
  const CLEARLY = GRAPHIC + 0.1;
  const BARELY = GRAPHIC + 0.3;

  it('eine lesbare Grundfarbe wird unverändert übernommen, eine andere nur so weit verändert wie nötig', () => {
    const project = { light: hardestProjectSurface('light'), dark: hardestProjectSurface('dark') };
    expect(
      violations((base, look, report) => {
        const { surface, bar } = projectRoles(base, look);
        const { accentSoft, accent } = accentRoles(base, look);
        for (const [role, color, own] of [
          ['bar', bar, [surface]],
          ['accent', accent, [accentSoft, project[look]]],
        ] as const) {
          const worst = (one: string): number =>
            Math.min(...[...own, ...graphicSurfaces(look)].map((each) => contrast(one, each)));
          if (worst(base) >= CLEARLY && color.toLowerCase() !== base.toLowerCase()) {
            report(`${role} ist ${color}, obwohl schon lesbar (${worst(base).toFixed(2)})`);
          }
          if (worst(base) < GRAPHIC && worst(color) > BARELY) {
            report(`${role} ${color} hat ${worst(color).toFixed(2)}, mehr als nötig`);
          }
        }
      }),
    ).toEqual([]);
  });

  /** Die größte Buntheit, die ein Bildschirm bei dieser Helligkeit und diesem Farbton zeigt. */
  const mostChroma = (lightness: number, hue: number): number => {
    let chroma = 0;
    while (fromOklch(lightness, chroma + 0.005, hue) !== null) chroma += 0.005;
    return chroma;
  };

  it('der Farbton bleibt in allen Rollen, und keine wird grau', () => {
    expect(
      violations((base, look, report) => {
        const { chroma, hue } = oklch(base);
        if (chroma < 0.05) return;
        const { surface, text, bar } = projectRoles(base, look);
        const { onAccent, accentSoft, accentSoftPressed, ...strong } = accentRoles(base, look);
        void onAccent; // Weiß oder fast Schwarz, darf ohne Farbe sein.
        const soft = { surface, accentSoft, accentSoftPressed };
        for (const [role, color] of Object.entries({ text, bar, ...strong, ...soft })) {
          const got = oklch(color);
          // Bei sehr blassen Farben verschiebt schon das Runden auf #RRGGBB den Farbton.
          if (got.chroma >= 0.03 && hueDistance(got.hue, hue) > 12) {
            report(`${role} ${color} hat Farbton ${got.hue.toFixed(0)} statt ${hue.toFixed(0)}`);
          }
          // Fast weiß oder fast schwarz ist kaum Farbe möglich, sonst muss sie zu sehen sein.
          const visible = role in soft ? 0.02 : 0.1;
          const wanted = Math.min(chroma, mostChroma(got.lightness, hue), visible) / 2;
          if (got.chroma < wanted) report(`${role} ${color} hat kaum noch Farbe`);
        }
      }),
    ).toEqual([]);
  });

  it('Grau bleibt grau und bekommt keinen Farbstich', () => {
    for (const look of looks) {
      for (const base of ['#000000', '#333333', '#808080', '#CCCCCC', '#FFFFFF']) {
        const roles = { ...projectRoles(base, look), ...accentRoles(base, look) };
        for (const [role, color] of Object.entries(roles)) {
          expect(oklch(color).chroma, `${look} ${base} ${role} ${color}`).toBeLessThan(0.01);
        }
      }
    }
  });
});

it.each(looks)('neutrale Farben in tokens.css stimmen mit den Testflächen überein (%s)', (look) => {
  const css = tokens.split(`[data-appearance='${look}']`)[1]?.split('}')[0];
  const { surface, raised, hover, active, pressed, ink, inkSecondary, inkMuted } = neutral[look];
  for (const [name, value] of Object.entries({
    'surface-sunken': surface,
    surface,
    'surface-raised': raised,
    'surface-hover': hover,
    'surface-active': active,
    'surface-pressed': pressed,
    ink,
    'ink-secondary': inkSecondary,
    'ink-muted': inkMuted,
  })) {
    expect(css?.toLowerCase()).toContain(`--${name}: ${value.toLowerCase()};`);
  }
});
