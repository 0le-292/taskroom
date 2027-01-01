import { useSyncExternalStore } from 'react';

import type { PeriodDays } from '@/lib/timeline';

/** Up to three messages, each with its own time and action. */
export interface Toast {
  /** Fortlaufend; unterscheidet zwei gleich lautende Meldungen. */
  key: number;
  kind:
    | 'completed'
    | 'cardRemoved'
    | 'matrixCardRemoved'
    | 'matrixDeleted'
    | 'cardRestoreUnavailable'
    | 'matrixCardRestoreUnavailable'
    | 'matrixRestoreUnavailable'
    | 'timelineDeleted'
    | 'timelineRestoreUnavailable'
    | 'plannedSnoozed'
    | 'plannedInInbox'
    | 'planReturns'
    | 'planReturned'
    | 'planMoved'
    | 'planRemoved'
    | 'columnDeleted'
    | 'deleted'
    | 'waiting'
    | 'snoozed'
    | 'notSaved'
    | 'undoUnavailable'
    | 'periodUndoUnavailable'
    | 'undoCompleteUnavailable'
    | 'appIconNotChanged'
    | 'progressUpdateDeleted'
    | 'checklistItemDeleted';
  /** The Column named in `columnDeleted`. */
  column?: string;
  nextDate?: string | null;
  /** The day or days named in `plannedSnoozed`, `planReturns` and `planMoved`. */
  days?: PeriodDays;
  /** What it is about, shown behind the message (#138). */
  title?: string | undefined;
  undo?: () => void;
}

export const TOAST_DURATION_MS = 10_000;
const MAX_TOASTS = 3;

let current: Toast[] = [];
let counter = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function showToast(toast: Omit<Toast, 'key'>): number {
  counter += 1;
  const key = counter;
  if (current.length === MAX_TOASTS && current[0]) remove(current[0].key);
  current = [...current, { ...toast, key }];
  timers.set(
    key,
    setTimeout(() => dismissToast(key), TOAST_DURATION_MS),
  );
  emit();
  return key;
}

/** Berichtigt die Meldung, aber nur, wenn sie noch dieselbe ist. Ihre Zeit läuft weiter. */
export function changeToast(key: number, change: Partial<Omit<Toast, 'key'>>): void {
  if (!timers.has(key)) return;
  current = current.map((item) => (item.key === key ? { ...item, ...change } : item));
  emit();
}

/** Schliesst die Meldung, aber nur, wenn sie noch dieselbe ist. */
export function dismissToast(key: number): void {
  if (!timers.has(key)) return;
  remove(key);
  emit();
}

function remove(key: number): void {
  clearTimeout(timers.get(key));
  timers.delete(key);
  current = current.filter((item) => item.key !== key);
}

/** Kann der Nutzer gerade noch etwas zurückholen? */
export function isUndoOffered(): boolean {
  return current.some((item) => item.undo !== undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToasts(): readonly Toast[] {
  return useSyncExternalStore(subscribe, () => current);
}
