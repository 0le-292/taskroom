/**
 * Color strength (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-color-strength` am
 * `html`-Element, wie Animation strength. Die Komponenten kennen die Stufen nicht.
 */
export const colorStrengths = ['subtle', 'normal', 'strong'] as const;
export type ColorStrength = (typeof colorStrengths)[number];

export function readColorStrength(): ColorStrength {
  try {
    const saved = localStorage.getItem('taskroom.colorStrength');
    return colorStrengths.find((v) => v === saved) ?? 'normal';
  } catch {
    return 'normal';
  }
}
export function applyColorStrength(strength = readColorStrength()): void {
  document.documentElement.dataset.colorStrength = strength;
}
export function chooseColorStrength(strength: ColorStrength): void {
  applyColorStrength(strength);
  try {
    localStorage.setItem('taskroom.colorStrength', strength);
  } catch {
    // Still works for this visit.
  }
}
