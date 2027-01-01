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

let current: readonly Toast[] = [];
let counter = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function set(next: readonly Toast[]): void {
  current = next;
  for (const listener of listeners) listener();
}

export function showToast(toast: Omit<Toast, 'key'>): number {
  counter += 1;
  const key = counter;
  for (const old of current.slice(0, -2)) dismissToast(old.key);
  timers.set(
    key,
    setTimeout(() => dismissToast(key), TOAST_DURATION_MS),
  );
  set([...current, { ...toast, key }]);
  return key;
}

export function changeToast(key: number, change: Partial<Omit<Toast, 'key'>>): void {
  if (current.some((toast) => toast.key === key))
    set(current.map((toast) => (toast.key === key ? { ...toast, ...change } : toast)));
}

export function dismissToast(key: number): void {
  clearTimeout(timers.get(key));
  timers.delete(key);
  if (current.some((toast) => toast.key === key)) set(current.filter((toast) => toast.key !== key));
}

export function isUndoOffered(): boolean {
  return current.some(({ undo }) => undo !== undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToasts(): readonly Toast[] {
  return useSyncExternalStore(subscribe, () => current);
}
