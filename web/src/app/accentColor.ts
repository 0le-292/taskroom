/**
 * Accent color (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-accent-color` am
 * `html`-Element. Welche Farben dahinter stehen, berechnet styles/colorRoles.ts.
 */
export const accentColors = ['rust', 'blue'] as const;
export type AccentColor = (typeof accentColors)[number];

// Vorgabe M8 (Issue #95): die Tests in lookSettings.test.ts legen das Verhalten fest, M8.3 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M8.3)', { cause: args });
}

/** Die gespeicherte Wahl (`taskroom.accentColor`), sonst `rust`. */
export function readAccentColor(): AccentColor {
  return notImplemented();
}

/** Zeigt eine Akzentfarbe an, beim Start die gespeicherte. */
export function applyAccentColor(color?: AccentColor): void {
  notImplemented(color);
}

/** Zeigt eine Akzentfarbe sofort an und merkt sie sich. */
export function chooseAccentColor(color: AccentColor): void {
  notImplemented(color);
}
