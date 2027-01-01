import { useSyncExternalStore } from 'react';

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
  /** What it is about, shown behind the message (#138). Given by the tests, not shown yet. */
  title?: string | undefined;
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
  current = { ...toast, key };
  clearTimeout(timer);
  timer = setTimeout(() => dismissToast(key), TOAST_DURATION_MS);
  emit();
  return key;
}

/** Berichtigt die Meldung, aber nur, wenn sie noch dieselbe ist. Ihre Zeit läuft weiter. */
export function changeToast(key: number, change: Partial<Omit<Toast, 'key'>>): void {
  if (current?.key !== key) return;
  current = { ...current, ...change };
  emit();
}

/** Schliesst die Meldung, aber nur, wenn sie noch dieselbe ist. */
export function dismissToast(key: number): void {
  if (current?.key !== key) {
    return;
  }
  current = null;
  clearTimeout(timer);
  emit();
}

/** Kann der Nutzer gerade noch etwas zurückholen? */
export function isUndoOffered(): boolean {
  return current?.undo !== undefined;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToast(): Toast | null {
  return useSyncExternalStore(subscribe, () => current);
}
