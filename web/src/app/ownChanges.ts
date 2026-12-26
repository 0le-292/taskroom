import type { OwnChange } from '@/lib/listRows';

/**
 * Merkt sich, welche Tasks der Nutzer hier gerade selbst ändert. Nur sie bewegen sich in den Listen;
 * was beim Laden oder von einem anderen Gerät kommt, steht einfach da (DESIGN.md 5.1).
 */
const changes = new Map<string, { kind: OwnChange }>();

/** So lange nach der Antwort kann die Anzeige noch nachziehen, etwa weil eine Liste neu gelesen wird. */
const SHOWN_AFTER_MS = 500;

export async function asOwnChange<T>(
  id: string,
  kind: OwnChange,
  run: () => Promise<T>,
): Promise<T> {
  const change = { kind };
  changes.set(id, change);
  try {
    return await run();
  } finally {
    setTimeout(() => {
      // A newer change of the same task may have taken over.
      if (changes.get(id) === change) changes.delete(id);
    }, SHOWN_AFTER_MS);
  }
}

export function ownChange(id: string): OwnChange | undefined {
  return changes.get(id)?.kind;
}
