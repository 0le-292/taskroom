/**
 * App icon (GLOSSARY.md): Das Symbol setzt und merkt sich iOS, deshalb steht es nie im Browser (DESIGN.md 2.1).
 * Gefragt wird die Hülle der iPhone-App (`ios/App/AppIcon.swift`).
 */
export const appIcons = ['lines', 't'] as const;
export type AppIcon = (typeof appIcons)[number];

/** `automatic` folgt der Darstellung der Symbole auf dem Home-Bildschirm. */
export const appIconAppearances = ['automatic', 'dark'] as const;
export type AppIconAppearance = (typeof appIconAppearances)[number];

interface Shell {
  /** Ein leerer Wunsch fragt nur. Die Antwort ist immer das, was gerade gesetzt ist. */
  postMessage: (wish: string) => Promise<unknown>;
}

declare global {
  interface Window {
    /** Gibt es nur in der iPhone-App, beide erst seit M8. Ältere Fassungen kennen nur `appIcon`. */
    webkit?: { messageHandlers?: { appIcon?: Shell; appIconAppearance?: Shell } };
  }
}

/** Das gesetzte Symbol; `undefined`, wenn sich hier keins wählen lässt. */
export async function readAppIcon(): Promise<AppIcon | undefined> {
  return ask('appIcon', appIcons).catch(() => undefined);
}

/** Schlägt fehl, wenn iOS den Wechsel ablehnt. */
export async function chooseAppIcon(icon: AppIcon): Promise<AppIcon | undefined> {
  return ask('appIcon', appIcons, icon);
}

/** `undefined`, wenn sich die Darstellung hier nicht wählen lässt. */
export async function readAppIconAppearance(): Promise<AppIconAppearance | undefined> {
  return ask('appIconAppearance', appIconAppearances).catch(() => undefined);
}

/** Schlägt fehl, wenn iOS den Wechsel ablehnt. */
export async function chooseAppIconAppearance(
  appearance: AppIconAppearance,
): Promise<AppIconAppearance | undefined> {
  return ask('appIconAppearance', appIconAppearances, appearance);
}

async function ask<T extends string>(
  what: 'appIcon' | 'appIconAppearance',
  known: readonly T[],
  wish: T | '' = '',
): Promise<T | undefined> {
  const answer = await window.webkit?.messageHandlers?.[what]?.postMessage(wish);
  return known.find((value) => value === answer);
}
