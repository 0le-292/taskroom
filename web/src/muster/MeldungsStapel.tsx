/** WEGWERF-MUSTER. Versuch 3: die Anzeige dazu. */
import { Toast as BaseToast } from '@base-ui/react/toast';
import { useSyncExternalStore } from 'react';

import { dismissToast, type Toast } from '@/app/toast';
import { toastText } from '@/app/ToastBar';
import { t } from '@/i18n/en';

import { HOECHSTENS, manager, type Daten } from './meldungen';

/** Im Context sheet stehen die Meldungen im Sheet, sonst über der Liste. */
const orte: { shell: HTMLElement | null; sheet: HTMLElement | null } = { shell: null, sheet: null };
const hoerer = new Set<() => void>();

function setzeOrt(ort: keyof typeof orte) {
  return (element: HTMLElement | null) => {
    orte[ort] = element;
    for (const melden of hoerer) melden();
  };
}
const shellRef = setzeOrt('shell');
const sheetRef = setzeOrt('sheet');

const useOrt = (): HTMLElement | null =>
  useSyncExternalStore(
    (melden) => {
      hoerer.add(melden);
      return () => hoerer.delete(melden);
    },
    () => orte.sheet ?? orte.shell,
  );

export function MeldungsStapel({ inContextSheet }: { inContextSheet: boolean }): React.JSX.Element {
  if (inContextSheet) return <div ref={sheetRef} className="meldungen-ort" />;
  return (
    <>
      <div ref={shellRef} className="meldungen-ort" />
      <BaseToast.Provider toastManager={manager} limit={HOECHSTENS}>
        <Liste />
      </BaseToast.Provider>
    </>
  );
}

/**
 * Base UI hält nach einer Berührung alle Meldungen an, bis man woanders hintippt. Am iPhone blieben sie dadurch
 * einfach stehen. Ein nachgestelltes „Maus ist woanders“ lässt ihre Zeit weiterlaufen.
 */
function nachBeruehrung({ pointerType }: { pointerType: string }): void {
  if (pointerType === 'mouse') return;
  setTimeout(
    () => document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })),
    400,
  );
}

function Liste(): React.JSX.Element | null {
  const { toasts } = BaseToast.useToastManager<Daten>();
  const ort = useOrt();
  if (!ort) return null;
  return (
    <BaseToast.Portal container={ort} className="meldungen-ort">
      <BaseToast.Viewport
        onPointerUp={nachBeruehrung}
        onPointerCancel={nachBeruehrung}
        className={`${ort === orte.sheet ? 'context-toast-region' : 'toast-region'} meldungen`}
      >
        {toasts.map((eintrag) => (
          <BaseToast.Root
            key={eintrag.id}
            toast={eintrag}
            // Base UI nennt jede Meldung „dialog“. Die App sperrt dann die Taste N und Esc.
            role="group"
            className="toast"
            swipeDirection={['down', 'left', 'right']}
          >
            {eintrag.data ? <Inhalt toast={eintrag.data.toast} /> : null}
          </BaseToast.Root>
        ))}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
}

function Inhalt({ toast }: { toast: Toast }): React.JSX.Element {
  return (
    <>
      <BaseToast.Description className="toast-text">
        <span className="toast-kind">{toastText(toast)}</span>
        {/* Ohne Namen wären drei gleiche „Completed“ nicht zu unterscheiden. */}
        {toast.about ? <span className="toast-about">{toast.about}</span> : null}
      </BaseToast.Description>
      <button
        type="button"
        className="toast-action"
        aria-label={toast.undo && toast.about ? `${t.toast.undo}: ${toast.about}` : undefined}
        onClick={() => {
          dismissToast(toast.key);
          toast.undo?.();
        }}
      >
        {toast.undo ? t.toast.undo : t.toast.dismiss}
      </button>
    </>
  );
}
