/**
 * Animation strength (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut am `html`-Element.
 * Was eine Stufe bedeutet, steht allein in tokens.css; die Komponenten kennen die Stufen nicht.
 */
export const animationStrengths = ['subtle', 'normal', 'strong'] as const;
export type AnimationStrength = (typeof animationStrengths)[number];

const storageKey = 'taskroom.animationStrength';

export function readAnimationStrength(): AnimationStrength {
  try {
    const saved = localStorage.getItem(storageKey);
    return animationStrengths.find((strength) => strength === saved) ?? 'normal';
  } catch {
    return 'normal';
  }
}

export function applyAnimationStrength(strength = readAnimationStrength()): void {
  document.documentElement.dataset.animationStrength = strength;
}

export function chooseAnimationStrength(strength: AnimationStrength): void {
  applyAnimationStrength(strength);
  try {
    localStorage.setItem(storageKey, strength);
  } catch {
    // The choice still works for this visit when browser storage is unavailable.
  }
}
