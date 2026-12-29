/**
 * Accent color (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-accent-color` am
 * `html`-Element. Welche Farben dahinter stehen, berechnet styles/colorRoles.ts.
 */
export const accentColors = ['rust', 'blue'] as const;
export type AccentColor = (typeof accentColors)[number];

export function readAccentColor(): AccentColor {
  try {
    const saved = localStorage.getItem('taskroom.accentColor');
    return accentColors.find((v) => v === saved) ?? 'rust';
  } catch {
    return 'rust';
  }
}
export function applyAccentColor(color = readAccentColor()): void {
  document.documentElement.dataset.accentColor = color;
}
export function chooseAccentColor(color: AccentColor): void {
  applyAccentColor(color);
  try {
    localStorage.setItem('taskroom.accentColor', color);
  } catch {
    // Still works for this visit.
  }
}
