/**
 * App icon (GLOSSARY.md): Das Symbol setzt und merkt sich iOS, deshalb steht es nie im Browser (DESIGN.md 2.1).
 * Gefragt wird die Hülle der iPhone-App (`ios/App/AppIcon.swift`).
 */
export const appIcons = ['lines', 't'] as const;
export type AppIcon = (typeof appIcons)[number];

interface Shell {
  /** Ein leerer Wunsch fragt nur. Die Antwort ist immer das gesetzte Symbol. */
  postMessage: (wish: AppIcon | '') => Promise<unknown>;
}

declare global {
  interface Window {
    /** Gibt es nur in der iPhone-App, `appIcon` erst seit M8. */
    webkit?: { messageHandlers?: { appIcon?: Shell } };
  }
}

/** Das gesetzte Symbol; `undefined`, wenn sich hier keins wählen lässt. */
export async function readAppIcon(): Promise<AppIcon | undefined> {
  return ask('').catch(() => undefined);
}

/** Schlägt fehl, wenn iOS den Wechsel ablehnt. */
export async function chooseAppIcon(icon: AppIcon): Promise<AppIcon | undefined> {
  return ask(icon);
}

async function ask(wish: AppIcon | ''): Promise<AppIcon | undefined> {
  const answer = await window.webkit?.messageHandlers?.appIcon?.postMessage(wish);
  return appIcons.find((icon) => icon === answer);
}
