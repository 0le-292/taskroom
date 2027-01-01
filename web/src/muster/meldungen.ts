/** WEGWERF-MUSTER. Versuch 3: mehrere Meldungen zugleich, verwaltet von Base UI Toast. */
import { Toast as BaseToast } from '@base-ui/react/toast';

import type { Toast } from '@/app/toast';

export interface Daten {
  toast: Toast;
}

/** So viele Meldungen sind zugleich zu sehen; ältere warten verdeckt, bis wieder Platz ist. */
export const HOECHSTENS = 3;

export const manager = BaseToast.createToastManager<Daten>();
const offen = new Map<number, Toast>();

export function zeigeMeldung(toast: Toast, dauer: number): void {
  offen.set(toast.key, toast);
  manager.add({
    id: String(toast.key),
    timeout: dauer,
    data: { toast },
    onRemove: () => offen.delete(toast.key),
  });
}

export function aendereMeldung(key: number, aenderung: Partial<Omit<Toast, 'key'>>): void {
  const bisher = offen.get(key);
  if (!bisher) return;
  const toast = { ...bisher, ...aenderung };
  offen.set(key, toast);
  manager.update(String(key), { data: { toast } });
}

export function schliesseMeldung(key: number): void {
  manager.close(String(key));
}

export const undoMoeglich = (): boolean => [...offen.values()].some(({ undo }) => undo);
