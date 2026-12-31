import { deviceSetting } from './deviceSetting';

/**
 * Color strength (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-color-strength` am
 * `html`-Element, wie Animation strength. Die Komponenten kennen die Stufen nicht.
 */
export const colorStrengths = ['subtle', 'normal', 'strong'] as const;
export type ColorStrength = (typeof colorStrengths)[number];

export const {
  read: readColorStrength,
  apply: applyColorStrength,
  choose: chooseColorStrength,
} = deviceSetting('colorStrength', colorStrengths, 'normal', (value) => {
  document.documentElement.dataset.colorStrength = value;
});
