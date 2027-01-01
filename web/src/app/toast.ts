import { useSyncExternalStore } from 'react';

import { aendereMeldung, schliesseMeldung, undoMoeglich, zeigeMeldung } from '@/muster/meldungen';
import { istNeu } from '@/muster/schalter';

/**
 * Die eine Meldung am unteren Rand (Spec M1, User Stories 18 und 21): 10 Sekunden sichtbar, eine
 * neue Meldung ersetzt die vorige.
 */
export interface Toast {
  /** Fortlaufend; unterscheidet zwei gleich lautende Meldungen. */
  key: number;
  kind:
    | 'completed'
    | 'cardRemoved'
    | 'cardRestoreUnavailable'
    | 'columnDeleted'
    | 'deleted'
    | 'waiting'
    | 'snoozed'
    | 'notSaved'
    | 'undoUnavailable'
    | 'undoCompleteUnavailable'
    | 'appIconNotChanged'
    | 'progressUpdateDeleted'
    | 'checklistItemDeleted';
  /** The Column named in `columnDeleted`. */
  column?: string;
  nextDate?: string | null;
  /** MUSTER: worum es geht; nur bei „Neu“ zu sehen. */
  about?: string | undefined;
  undo?: () => void;
}

export const TOAST_DURATION_MS = 10_000;

let current: Toast | null = null;
let counter = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function showToast(toast: Omit<Toast, 'key'>): number {
  counter += 1;
  const key = counter;
  if (istNeu('meldungen')) {
    zeigeMeldung({ ...toast, key }, TOAST_DURATION_MS);
    return key;
  }
  current = { ...toast, key };
  clearTimeout(timer);
  timer = setTimeout(() => dismissToast(key), TOAST_DURATION_MS);
  emit();
  return key;
}

/** Berichtigt die Meldung, aber nur, wenn sie noch dieselbe ist. Ihre Zeit läuft weiter. */
export function changeToast(key: number, change: Partial<Omit<Toast, 'key'>>): void {
  aendereMeldung(key, change);
  if (current?.key !== key) return;
  current = { ...current, ...change };
  emit();
}

/** Schliesst die Meldung, aber nur, wenn sie noch dieselbe ist. */
export function dismissToast(key: number): void {
  schliesseMeldung(key);
  if (current?.key !== key) {
    return;
  }
  current = null;
  clearTimeout(timer);
  emit();
}

/** Kann der Nutzer gerade noch etwas zurückholen? */
export function isUndoOffered(): boolean {
  return current?.undo !== undefined || undoMoeglich();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToast(): Toast | null {
  return useSyncExternalStore(subscribe, () => current);
}
