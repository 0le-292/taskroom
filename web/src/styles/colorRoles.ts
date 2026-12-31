/**
 * Berechnete Farben (DESIGN.md 2.3 bis 2.5): Akzent und Project-Farben entstehen aus je einer Grundfarbe,
 * getrennt für hell und dunkel. Neben tokens.css ist das die einzige Stelle mit Farbwerten; die Komponenten
 * kennen nur die Rollen (`--accent`, `--project-surface` …).
 *
 * Eine Farbe ist immer `#RRGGBB`.
 */

/** Die gezeigte Appearance (GLOSSARY.md): `System` ist hier schon entschieden (app/appearance.ts). */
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

// OKLab keeps hue stable while moving a color towards the required contrast.
// Only reduce chroma when the new lightness would put it outside sRGB.
type RGB = [number, number, number];
function linear(hex: string): RGB {
  const channel = (i: number) => {
    const x = parseInt(hex.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
}
function luminance(hex: string) {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function palette(hex: string) {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bAxis = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const chroma = Math.hypot(a, bAxis);
  function tone(level: number, saturation = chroma) {
    let scale = Math.min(saturation / (chroma || 1), 1);
    while (true) {
      const x = (level + scale * (0.3963377774 * a + 0.2158037573 * bAxis)) ** 3;
      const y = (level - scale * (0.1055613458 * a + 0.0638541728 * bAxis)) ** 3;
      const z = (level - scale * (0.0894841775 * a + 1.291485548 * bAxis)) ** 3;
      const channels = [
        4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
        -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
        -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
      ];
      if (channels.every((c) => c >= 0 && c <= 1) || scale < 0.0001) {
        return (
          '#' +
          channels
            .map((c) => {
              const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
              return Math.round(v * 255)
                .toString(16)
                .padStart(2, '0');
            })
            .join('')
        );
      }
      scale *= 0.94;
    }
  }
  return { lightness, chroma, hue: Math.atan2(bAxis, a), tone };
}

/** Hue of yellow in OKLab, in radians. */
const YELLOW = 1.8;

// WCAG relative luminance of the limiting neutral backgrounds (DESIGN.md 2.2).
function roles(base: string, look: ShownAppearance, kind: 'accent' | 'project') {
  const accent = kind === 'accent';
  const dark = look === 'dark';
  const { lightness, chroma, hue, tone } = palette(base);
  // Light surfaces follow the approved ones: a little lighter under a lighter base, and clearer around
  // yellow, which otherwise looks grey at this lightness. The accent stays quieter than the projects.
  const lift = Math.min(Math.max(0.2 * (lightness - 0.53), 0), 0.025);
  const yellow = Math.max(Math.cos(hue - YELLOW), 0) ** 4;
  const surface = dark
    ? tone(accent ? 0.3 : 0.308, 0.043)
    : accent
      ? tone(0.938, 0.022)
      : tone(0.938 + lift + 0.006 * yellow, 0.028 + 0.008 * yellow);
  // Include the worst possible project surface for an accent used across projects.
  const background = dark
    ? Math.max(luminance('#2A2927'), luminance(surface), accent ? 0.035 : 0)
    : Math.min(luminance('#F1EFEC'), luminance(surface), accent ? 0.81 : 1);
  const enough = (color: string) =>
    dark
      ? luminance(color) + 0.05 >= 3 * (background + 0.05)
      : 3 * (luminance(color) + 0.05) <= background + 0.05;
  let bar = base;
  if (!enough(base)) {
    let low = 0,
      high = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2;
      const candidate = tone(mid);
      const ok = enough(candidate);
      if (ok) bar = candidate;
      if (ok === dark) high = mid;
      else low = mid;
    }
  }
  // Keep text clear even on pressed surfaces.
  const text = dark ? tone(accent ? 0.804 : 0.838, 0.094) : tone(0.483, chroma * 0.86);
  return { surface, text, bar };
}
export function projectRoles(base: string, look: ShownAppearance): ProjectRoles {
  return roles(base, look, 'project');
}
export function accentRoles(base: string, look: ShownAppearance): AccentRoles {
  const { surface: accentSoft, text: accentText, bar: accent } = roles(base, look, 'accent');
  const { lightness, tone } = palette(accent);
  const dark = look === 'dark';
  const accentSoftPressed = tone(dark ? 0.345 : 0.905, dark ? 0.055 : 0.04);
  const y = luminance(accent);
  const white = 1.05 / (y + 0.05) >= 4.5;
  const ink = tone(0.195, 0.04);
  const onAccent = white
    ? '#FFFFFF'
    : (y + 0.05) / (luminance(ink) + 0.05) >= 4.5
      ? ink
      : '#000000';
  // Move away from the label, reversing near black and white where there is no room.
  const direction = white ? (lightness < 0.18 ? 0.08 : -0.04) : lightness < 0.89 ? 0.04 : -0.04;
  return {
    accent,
    accentText,
    accentSoft,
    accentSoftPressed,
    onAccent,
    accentHover: tone(lightness + direction),
    accentPressed: tone(lightness + direction * 2),
  };
}
