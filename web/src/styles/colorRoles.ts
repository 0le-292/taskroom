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

// Vorgabe M8 (Issue #95): die Tests in colorRoles.test.ts legen das Verhalten fest, M8.3 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M8.3)', { cause: args });
}

/** Alle Rollen der Akzentfarbe aus einer beliebigen Grundfarbe. */
export function accentRoles(base: string, appearance: ShownAppearance): AccentRoles {
  return notImplemented(base, appearance);
}

/** Alle Rollen einer Project-Farbe aus einer beliebigen Grundfarbe. */
export function projectRoles(base: string, appearance: ShownAppearance): ProjectRoles {
  return notImplemented(base, appearance);
}
