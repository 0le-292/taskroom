import { deviceSetting } from './deviceSetting';

/**
 * Accent color (GLOSSARY.md): gilt je Gerät und wirkt über das Attribut `data-accent-color` am
 * `html`-Element. Welche Farben dahinter stehen, berechnet styles/colorRoles.ts. Dazu wechselt das Symbol
 * im Browser-Tab, das der Browser nur als fertige Datei kennt (DESIGN.md 6).
 */
export const accentColors = ['rust', 'blue'] as const;
export type AccentColor = (typeof accentColors)[number];

const tabIcons: Record<AccentColor, string> = {
  rust: '/icon-192.png',
  blue: '/icon-192-blue.png',
};

export const {
  read: readAccentColor,
  apply: applyAccentColor,
  choose: chooseAccentColor,
} = deviceSetting('accentColor', accentColors, 'rust', (value) => {
  document.documentElement.dataset.accentColor = value;
  document.querySelector('link[rel="icon"]')?.setAttribute('href', tabIcons[value]);
});

/** Meldet jede neue Wahl, für die wenigen Stellen, die keine Design-Werte benutzen können. */
export function subscribeToAccentColor(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-accent-color'] });
  return () => observer.disconnect();
}
