/** WEGWERF-MUSTER. Misst am Gerät nach, ob ein Feld im Sheet über der Tastatur liegt. */
export const eingebettet = window.self !== window.top;

let text = 'Tastatur: noch nichts gemessen. Öffne einmal „New task“ und tippe etwas.';
const hoerer = new Set<() => void>();

export const messung = {
  lies: (): string => text,
  hoere: (melden: () => void): (() => void) => {
    hoerer.add(melden);
    return () => hoerer.delete(melden);
  },
};

function miss(): void {
  const feld = document.activeElement;
  const sicht = window.visualViewport;
  if (!(feld instanceof HTMLInputElement) || !feld.closest('.dialog') || !sicht) return;
  const unten = feld.closest('.dialog')?.getBoundingClientRect().bottom ?? 0;
  const tastatur = Math.round(window.innerHeight - sicht.height);
  const frei = Math.round(sicht.offsetTop + sicht.height - unten);
  const art = feld.closest('.drawer-viewport') ? 'Neu' : 'Alt';
  text =
    tastatur < 60
      ? `Tastatur (${art}): keine bemerkt.`
      : `Tastatur (${art}): ${tastatur} px hoch, das Sheet ${
          frei >= -2 ? `endet ${Math.max(0, frei)} px darüber` : `steckt ${-frei} px darunter`
        }.`;
  for (const melden of hoerer) melden();
}

document.addEventListener('input', () => setTimeout(miss, 300), true);
