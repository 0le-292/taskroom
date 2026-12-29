/**
 * Berechnete Farben (DESIGN.md 2.3 bis 2.5): Akzent und Project-Farben entstehen aus je einer Grundfarbe,
 * getrennt für hell und dunkel. Neben tokens.css ist das die einzige Stelle mit Farbwerten; die Komponenten
 * kennen nur die Rollen (`--accent`, `--project-surface` …).
 *
 * Eine Farbe ist immer `#RRGGBB`.
 */

/** Das gezeigte Aussehen. `System` ist hier schon entschieden (appearance.ts). */
export type ShownAppearance = 'light' | 'dark';

/** Was `--accent…` und `--on-accent` bedeuten, steht in DESIGN.md 2.3. */
export interface AccentRoles {
  /** Die Grundfarbe, nur so weit verändert, wie es die Lesbarkeit verlangt. */
  accent: string;
  /** Hauptknopf unter dem Mauszeiger. */
  accentHover: string;
  /** Hauptknopf gedrückt. */
  accentPressed: string;
  accentSoft: string;
  /** Gewähltes gedrückt. */
  accentSoftPressed: string;
  accentText: string;
  /** Schrift und Haken auf `accent`, `accentHover` und `accentPressed`. */
  onAccent: string;
}

/** Was `--project-…` bedeutet, steht in DESIGN.md 2.4. */
export interface ProjectRoles {
  surface: string;
  text: string;
  /** Die Grundfarbe, nur so weit verändert, wie es die Lesbarkeit verlangt. */
  bar: string;
}

/**
 * Grundfarben der mitgelieferten Farben. Hell und dunkel haben je eine eigene: Aus dem hellen Balken lässt sich
 * der dunkle nicht so berechnen, dass er dem abgenommenen Aussehen entspricht. Eine frei gewählte Farbe (nach M8)
 * ist eine einzige und gilt für beide.
 */
export const accentBases = {
  rust: { light: '#B4522B', dark: '#DD7E53' },
  blue: { light: '#2A5FCB', dark: '#82A8F5' },
} as const satisfies Record<string, Record<ShownAppearance, string>>;

/** Schlüssel sind die gespeicherten Namen (Spec M8, Datenmodell). */
export const projectBases = {
  blue: { light: '#2F62D3', dark: '#6F98F2' },
  green: { light: '#269C5F', dark: '#3DB978' },
  violet: { light: '#7F50D2', dark: '#A680EC' },
  amber: { light: '#A9870F', dark: '#D3A913' },
  rose: { light: '#CB4682', dark: '#DD6099' },
  teal: { light: '#3591D0', dark: '#5FB1E2' },
  orange: { light: '#C8711D', dark: '#E28D3D' },
  lime: { light: '#5F9B39', dark: '#87C760' },
} as const satisfies Record<string, Record<ShownAppearance, string>>;

type Triple = [number, number, number];
interface Oklch {
  l: number;
  c: number;
  h: number;
}
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number): number =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
function rgb(hex: string): Triple {
  const at = (i: number): number => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255);
  return [at(1), at(3), at(5)];
}
const lum = (hex: string): number => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (x: string, y: string): number => {
  const a = lum(x),
    b = lum(y);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
function parse(hex: string): Oklch {
  const [r, g, b] = rgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(A, B),
    h: Math.atan2(B, A),
  };
}
function channels({ l: L, c, h }: Oklch): Triple {
  const a = c * Math.cos(h),
    b = c * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
function toHex(color: Oklch): string {
  let c = color.c;
  const l = Math.min(1, Math.max(0, color.l));
  while (c > 0 && channels({ l, c, h: color.h }).some((x) => x < -0.0001 || x > 1.0001))
    c = Math.max(0, c - 0.002);
  return (
    '#' +
    channels({ l, c, h: color.h })
      .map((x) =>
        Math.round(fromLinear(Math.min(1, Math.max(0, x))) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
const neutral = {
  light: ['#FFFFFF', '#FFFFFF', '#F7F5F3', '#F1EFEC', '#E8E5E1'],
  dark: ['#161616', '#212121', '#1E1D1C', '#2A2927', '#353331'],
};
/** Verschiebt die Helligkeit, bis jeder Kontrast stimmt. */
function legible(
  start: Oklch,
  first: string,
  look: ShownAppearance,
  surfaces: string[],
  minimum: number,
): string {
  let hex = first;
  const step = look === 'light' ? -0.002 : 0.002;
  for (
    let l = start.l;
    surfaces.some((s) => contrast(hex, s) < minimum) && l > -0.01 && l < 1.01;
    l += step
  )
    hex = toHex({ ...start, l });
  return hex;
}
const tint = (c: number): number => Math.min(1, c / 0.06);
function soft(b: Oklch, look: ShownAppearance, shift = 0): string {
  return look === 'light'
    ? toHex({ l: 0.951 - shift, c: 0.027 * tint(b.c), h: b.h })
    : toHex({ l: 0.307 + shift, c: 0.04 * (b.c / 0.14) ** 0.53, h: b.h });
}
const cache = new Map<ShownAppearance, string>();
function hardest(look: ShownAppearance): string {
  const known = cache.get(look);
  if (known) return known;
  const all = Array.from({ length: 72 }, (_, i) =>
    [0, 0.1, 0.35].map((c) => soft({ l: 0.5, c, h: (i * Math.PI) / 36 }, look)),
  ).flat();
  all.sort((x, y) => lum(x) - lum(y));
  const found = (look === 'light' ? all[0] : all.at(-1)) ?? '';
  cache.set(look, found);
  return found;
}
function text(b: Oklch, look: ShownAppearance, surfaces: string[]): string {
  const start =
    look === 'light'
      ? { l: 0.483 + 0.066 * (b.l - 0.6), c: 0.13 * (b.c / 0.14) ** 0.808, h: b.h }
      : { l: 0.792 + 0.03 + 0.25 * (b.l - 0.72), c: 0.094 * tint(b.c), h: b.h };
  return legible(start, toHex(start), look, [...neutral[look], ...surfaces], 4.5);
}

export function accentRoles(base: string, look: ShownAppearance): AccentRoles {
  const b = parse(base);
  const accentSoft = soft(b, look);
  const accentSoftPressed = soft(b, look, 0.05);
  const accent = legible(
    b,
    base,
    look,
    [...neutral[look].slice(0, 4), accentSoft, hardest(look)],
    3,
  );
  const parsed = parse(accent);
  const now = { ...parsed, l: parsed.l < 0.1 ? 0.12 : parsed.l };
  const white = contrast('#ffffff', accent) >= 4.5;
  const onAccent = white
    ? '#ffffff'
    : ([0.197, 0.15, 0.1, 0]
        .map((l) => toHex({ l, c: 0.04 * tint(b.c), h: b.h }))
        .find((c) => contrast(c, accent) >= 4.5) ?? '#000000');
  let away = white ? -1 : 1;
  if (now.l + away * 0.09 < 0.1 || now.l + away * 0.09 > 1) away = -away;
  return {
    accent,
    accentSoft,
    accentSoftPressed,
    onAccent,
    accentHover: toHex({ ...now, l: now.l + away * 0.04 }),
    accentPressed: toHex({ ...now, l: now.l + away * 0.09 }),
    accentText: text(b, look, [accentSoft, accentSoftPressed, hardest(look)]),
  };
}
export function projectRoles(base: string, look: ShownAppearance): ProjectRoles {
  const b = parse(base);
  const surface = soft(b, look);
  return {
    surface,
    text: text(b, look, [surface]),
    bar: legible(b, base, look, [...neutral[look].slice(0, 4), surface], 3),
  };
}
