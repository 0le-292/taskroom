/**
 * Color strength (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-color-strength` am
 * `html`-Element, wie Animation strength. Die Komponenten kennen die Stufen nicht.
 */
export const colorStrengths = ['subtle', 'normal', 'strong'] as const;
export type ColorStrength = (typeof colorStrengths)[number];

// Vorgabe M8 (Issue #95): die Tests in lookSettings.test.ts legen das Verhalten fest, M8.3 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M8.3)', { cause: args });
}

/** Die gespeicherte Wahl (`taskroom.colorStrength`), sonst `normal`. */
export function readColorStrength(): ColorStrength {
  return notImplemented();
}

/** Zeigt eine Stufe an, beim Start die gespeicherte. */
export function applyColorStrength(strength?: ColorStrength): void {
  notImplemented(strength);
}

/** Zeigt eine Stufe sofort an und merkt sie sich. */
export function chooseColorStrength(strength: ColorStrength): void {
  notImplemented(strength);
}
