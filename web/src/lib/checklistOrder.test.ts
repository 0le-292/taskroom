import { expect, it } from 'vitest';

import { checklistOf, positionForUndo, progressUpdatesOf, type ChecklistItem } from './checklist';

function item(id: string, position: number): ChecklistItem {
  return {
    id,
    owner: 'u1',
    task: 't1',
    title: id,
    done: false,
    position,
    created: '2026-12-16 10:00:00.000Z',
    updated: '2026-12-16 10:00:00.000Z',
  };
}

it('Undo stellt den gelöschten letzten Punkt vor dem inzwischen angehängten wieder her', () => {
  const first = item('a', 1);
  const deleted = { ...item('b', 2), done: true };
  const list = [first, deleted];
  list.pop();
  list.push(item('c', first.position + 1));

  const restored = {
    ...deleted,
    position: positionForUndo(list, deleted),
    created: '2026-12-16 10:01:00.000Z',
  };
  expect(restored.position).toBe(1.5);
  expect(checklistOf([...list, restored], 't1')).toEqual([first, restored, item('c', 2)]);
});

it('Undo behält eine Position, die nur in einer anderen Task belegt ist', () => {
  const other = { ...item('x', 1.25), task: 't2' };
  expect(positionForUndo([item('a', 1), item('c', 2), other], item('b', 1.25))).toBe(1.25);
});

it('Undo setzt den Punkt bei belegter erster Position vor die anderen Punkte', () => {
  expect(positionForUndo([item('b', 1), item('c', 1)], item('a', 1))).toBe(0);
});

it('sortiert bei Gleichstand nach ID wie die Datenbank, unabhängig von der Sprache', () => {
  const items = ['aa', 'ab', 'Z'].map((id) => item(id, 1));
  const updates = items.map((i) => ({ ...i, written_at: i.created, text: i.title }));
  expect(checklistOf(items, 't1').map((i) => i.id)).toEqual(['Z', 'aa', 'ab']);
  expect(progressUpdatesOf(updates, 't1').map((i) => i.id)).toEqual(['ab', 'aa', 'Z']);
});
