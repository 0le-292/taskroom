/**
 * WEGWERF-MUSTER (Branch muster/libraries), nicht mergen.
 * Die drei Umschalter „Alt / Neu“. Die App fragt sie an vier Stellen ab: DialogShell, TaskChecklist,
 * BoardView und toast/ToastBar. Ohne das Muster gilt Alt, damit die Tests der App den heutigen Stand prüfen.
 */
import { useSyncExternalStore } from 'react';

export type Versuch = 'sheets' | 'ziehen' | 'meldungen';

const stand: Record<Versuch, boolean> = { sheets: false, ziehen: false, meldungen: false };
const hoerer = new Set<() => void>();

export function istNeu(versuch: Versuch): boolean {
  return stand[versuch];
}

export function setzeNeu(versuch: Versuch, neu: boolean): void {
  stand[versuch] = neu;
  for (const melden of hoerer) melden();
}

export function useNeu(versuch: Versuch): boolean {
  return useSyncExternalStore(
    (melden) => {
      hoerer.add(melden);
      return () => hoerer.delete(melden);
    },
    () => stand[versuch],
  );
}
