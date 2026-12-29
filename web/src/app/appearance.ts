/**
 * Appearance (GLOSSARY.md): gilt je Gerät und wirkt nur über das Attribut `data-appearance` am `html`-Element.
 * Dort steht immer das gezeigte Aussehen, `light` oder `dark`, nie `system`: Die Styles kennen nur diese zwei.
 */
export const appearances = ['light', 'dark', 'system'] as const;
export type Appearance = (typeof appearances)[number];

// Vorgabe M8 (Issue #95): die Tests in lookSettings.test.ts legen das Verhalten fest, M8.3 setzt es um.

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M8.3)', { cause: args });
}

/** Die gespeicherte Wahl (`taskroom.appearance`), sonst `light`. */
export function readAppearance(): Appearance {
  return notImplemented();
}

/**
 * Zeigt ein Aussehen an, beim Start das gespeicherte. `system` folgt ab dann dem Gerät
 * (`prefers-color-scheme`), auch wenn es sich im Betrieb ändert, bis ein anderes Aussehen gezeigt wird.
 */
export function applyAppearance(appearance?: Appearance): void {
  notImplemented(appearance);
}

/** Zeigt ein Aussehen sofort an und merkt es sich. */
export function chooseAppearance(appearance: Appearance): void {
  notImplemented(appearance);
}
