import { deviceSetting } from './deviceSetting';

/**
 * Accent color (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-accent-color` am
 * `html`-Element. Welche Farben dahinter stehen, berechnet styles/colorRoles.ts.
 */
export const accentColors = ['rust', 'blue'] as const;
export type AccentColor = (typeof accentColors)[number];

export const {
  read: readAccentColor,
  apply: applyAccentColor,
  choose: chooseAccentColor,
} = deviceSetting('accentColor', accentColors, 'rust', (value) => {
  document.documentElement.dataset.accentColor = value;
});

/** Meldet jede neue Wahl, für die wenigen Stellen, die keine Design-Werte benutzen können. */
export function subscribeToAccentColor(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-accent-color'] });
  return () => observer.disconnect();
}
