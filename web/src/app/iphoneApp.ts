import { isSaving } from '@/lib/pb';

import { queryClient } from './queryClient';
import { isTitleWaiting } from './CaptureDialog';
import { isUndoOffered } from './toast';

/**
 * Was die iPhone-App (GLOSSARY.md, iPhone app) von der Seite wissen und auslösen darf. Die App selbst ist
 * nur eine Hülle (ADR 0005): Ob gerade ein Text angefangen ist, weiß allein Taskroom. Im Browser ruft das
 * niemand auf, dort ändert sich nichts.
 */
interface IphoneApp {
  /** Bei der Rückkehr aus dem Hintergrund und bei „Try again“. `offline`: Taskroom antwortet nicht. */
  returned: () => Promise<Answer>;
  /** Tipp auf eine Task im Widget. Öffnet sie ohne Neuladen, damit kein angefangener Text verloren geht. */
  openTask: (id: string) => void;
  /** Tipp auf einen TEP im Widget. Öffnet die Ansicht TEPs, ebenso ohne Neuladen. */
  openTeps: () => void;
}

type Answer = 'ready' | 'offline';

declare global {
  interface Window {
    taskroomApp?: IphoneApp;
  }
}

/** VPN On Demand kommt oft erst durch die erste Anfrage in Gang. */
const TRIES = 3;
const PAUSE_MS = 1500;
const TIMEOUT_MS = 5000;

let wasOffline = false;

export function installIphoneApp({
  refresh,
  openTask,
  openTeps,
}: {
  refresh: () => void;
  openTask: (id: string) => void;
  openTeps: () => void;
}): void {
  window.taskroomApp = {
    returned: () => returnToApp({ refresh, reload: () => window.location.reload() }),
    openTask: (id) => openFromWidget(() => openTask(id)),
    openTeps: () => openFromWidget(openTeps),
  };
}

const DIALOG = '[role="dialog"]';

let stopWaiting: () => void = () => undefined;

/**
 * Ein offenes Fenster läge vor der Task oder den TEPs. Ohne Text geht es deshalb zu; mit angefangenem Text bleibt es
 * stehen, und das Ziel kommt, sobald es gespeichert oder geschlossen ist (Spec M7, User Story 13).
 */
function openFromWidget(open: () => void): void {
  stopWaiting();
  const dialog = document.querySelector(DIALOG);
  if (dialog === null) {
    open();
    return;
  }
  // Decided once: a dialog the user is just emptying must not close under their hands.
  const closing = !hasTypedText(dialog);
  const observer = new MutationObserver(proceed);
  stopWaiting = () => observer.disconnect();
  observer.observe(document.body, { childList: true, subtree: true });
  proceed();

  function proceed(): void {
    const shown = document.querySelector(DIALOG);
    if (shown === null) {
      observer.disconnect();
      open();
    } else if (closing && !hasTypedText(shown)) {
      // Escape on a page inside the Context sheet only leads back, so it may take several.
      shown.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
  }
}

/**
 * Fragt nach der Fassung auf dem Server und lädt eine neue sofort, außer es ist irgendwo ein Text
 * angefangen; dann kommt sie bei der nächsten Rückkehr (Spec M7, User Story 1).
 */
export async function returnToApp({
  refresh,
  reload,
}: {
  refresh: () => void;
  reload: () => void;
}): Promise<Answer> {
  const served = await servedVersion();
  if (served === undefined) {
    wasOffline = true;
    return 'offline';
  }
  if (served !== versionOf(document) && !hasUnsavedText()) {
    // Loading can take a while. Until then the old page must not take any text that would be lost.
    document.body.toggleAttribute('inert', true);
    reload();
  } else if (wasOffline) {
    // The refresh on returning (main.tsx) had no connection yet.
    refresh();
  }
  wasOffline = false;
  return 'ready';
}

async function servedVersion(): Promise<string | undefined> {
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    try {
      const response = await fetch('/', {
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) continue;
      const version = versionOf(
        new DOMParser().parseFromString(await response.text(), 'text/html'),
      );
      // Without any files it is not Taskroom that answered, but for example a Wi-Fi login page.
      if (version !== '') return version;
    } catch {
      // No connection yet, the next attempt may have one.
    }
  }
  return undefined;
}

/** Der Bau gibt jeder geänderten Datei einen neuen Namen; die Namen zusammen sind die Fassung. */
function versionOf(page: Document): string {
  const files = page.querySelectorAll(
    'script[src^="/assets/"], link[rel="stylesheet"][href^="/assets/"]',
  );
  return [...files]
    .map((file) => file.getAttribute('src') ?? file.getAttribute('href'))
    .sort()
    .join(' ');
}

function hasUnsavedText(): boolean {
  return (
    isSaving() ||
    isUndoOffered() ||
    isTitleWaiting() ||
    // By convention, the key of every Draft kept in memory starts with a name ending in "-draft".
    queryClient
      .getQueryCache()
      .getAll()
      .some(
        ({ queryKey, state }) => String(queryKey[0]).endsWith('-draft') && isDraft(state.data),
      ) ||
    hasTypedText(document)
  );
}

function hasTypedText(part: ParentNode): boolean {
  return [...part.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TEXT_FIELDS)].some(
    ({ value }) => value.trim() !== '',
  );
}

/** Die Note speichert von selbst, während sie offen ist; was davon noch fehlt, steht in ihrem Draft. */
const TEXT_FIELDS =
  'input:not([type="checkbox"], [type="radio"], [type="hidden"]), textarea:not(.task-note-editor *)';

function isDraft(data: unknown): boolean {
  if (data === undefined || data === null) return false;
  if (typeof data === 'string') return data.trim() !== '';
  // An emptied field whose earlier texts have all been sent. Anything unknown counts as a Draft.
  const isEmpty =
    typeof data === 'object' &&
    'text' in data &&
    String(data.text).trim() === '' &&
    // A Note that was emptied but not saved is unsaved, too.
    !('base' in data) &&
    !('sending' in data && Array.isArray(data.sending) && data.sending.length > 0);
  return !isEmpty;
}
