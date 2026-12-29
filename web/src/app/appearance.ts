/**
 * Appearance (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-appearance` am `html`-Element.
 * Dort steht immer das gezeigte Aussehen, `light` oder `dark`, nie `system`: Die Styles kennen nur diese zwei.
 */
export const appearances = ['light', 'dark', 'system'] as const;
export type Appearance = (typeof appearances)[number];

let stopFollowing: () => void = () => undefined;
export function readAppearance(): Appearance {
  try {
    const saved = localStorage.getItem('taskroom.appearance');
    return appearances.find((v) => v === saved) ?? 'light';
  } catch {
    return 'light';
  }
}
export function applyAppearance(appearance = readAppearance()): void {
  stopFollowing();
  if (appearance !== 'system') {
    document.documentElement.dataset.appearance = appearance;
    return;
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const show = (): void => {
    document.documentElement.dataset.appearance = media.matches ? 'dark' : 'light';
  };
  show();
  media.addEventListener('change', show);
  stopFollowing = () => media.removeEventListener('change', show);
}
export function chooseAppearance(appearance: Appearance): void {
  applyAppearance(appearance);
  try {
    localStorage.setItem('taskroom.appearance', appearance);
  } catch {
    // Still works for this visit.
  }
}
