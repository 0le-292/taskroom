import { deviceSetting } from './deviceSetting';

/**
 * Appearance (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-appearance` am `html`-Element.
 * Dort steht immer das gezeigte Aussehen, `light` oder `dark`, nie `system`: Die Styles kennen nur diese zwei.
 */
export const appearances = ['light', 'dark', 'system'] as const;
export type Appearance = (typeof appearances)[number];

let system: MediaQueryList | undefined;
function display(look: 'light' | 'dark') {
  const root = document.documentElement;
  root.dataset.appearance = look;
  const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const status = document.querySelector<HTMLMetaElement>(
    'meta[name="apple-mobile-web-app-status-bar-style"]',
  );
  if (status) status.content = look === 'dark' ? 'black-translucent' : 'default';
  if (theme) theme.content = getComputedStyle(root).getPropertyValue('--surface').trim();
}
function followSystem() {
  display(system?.matches ? 'dark' : 'light');
}
function show(choice: Appearance) {
  system?.removeEventListener('change', followSystem);
  if (choice === 'system') {
    system = window.matchMedia('(prefers-color-scheme: dark)');
    system.addEventListener('change', followSystem);
    followSystem();
  } else display(choice);
}
export const {
  read: readAppearance,
  apply: applyAppearance,
  choose: chooseAppearance,
} = deviceSetting('appearance', appearances, 'light', show);
