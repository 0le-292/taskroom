import { deviceSetting } from './deviceSetting';

/**
 * Animation strength (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut am `html`-Element.
 * Was eine Stufe bedeutet, steht allein in tokens.css; die Komponenten kennen die Stufen nicht.
 */
export const animationStrengths = ['subtle', 'normal', 'strong'] as const;
export type AnimationStrength = (typeof animationStrengths)[number];

export const {
  read: readAnimationStrength,
  apply: applyAnimationStrength,
  choose: chooseAnimationStrength,
} = deviceSetting('animationStrength', animationStrengths, 'normal', (value) => {
  document.documentElement.dataset.animationStrength = value;
});
