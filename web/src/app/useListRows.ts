import { useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import { playMotion } from '@/components/motion';
import { nextRows, restingRows, settleRow, type ListRow, type RowPhase } from '@/lib/listRows';
import type { Task } from '@/lib/tasks';

import { ownChange } from './ownChanges';

/** Die Zeilen einer Liste von Tasks, samt denen, die gerade noch hinausgehen (listRows.ts). */
export function useListRows(tasks: readonly Task[]): {
  rows: readonly ListRow[];
  settle: (id: string) => void;
} {
  const [shown, setShown] = useState(() => restingRows(tasks));
  const rows = nextRows(shown, tasks, ownChange);
  if (rows !== shown) setShown(rows);
  return { rows, settle: (id) => setShown((current) => settleRow(current, id)) };
}

/** Bewegt die Zeile nach ihrer Phase und meldet, wenn sie zur Ruhe gekommen ist. */
export function useRowMotion(
  phase: RowPhase,
  onSettled: () => void,
): RefObject<HTMLLIElement | null> {
  const row = useRef<HTMLLIElement>(null);
  const settled = useEffectEvent(onSettled);
  useLayoutEffect(() => {
    if (phase === 'resting' || !row.current) return;
    return playMotion(row.current, phase, () => settled());
  }, [phase]);
  return row;
}
