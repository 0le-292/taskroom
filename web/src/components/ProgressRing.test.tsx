import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { ProgressRing } from './ProgressRing';

/** Abschnitte des Rings der Reihe nach: „x“ erledigt, „-“ offen. */
function parts(done: number, total: number): string {
  const ring = document.createElement('div');
  ring.innerHTML = renderToStaticMarkup(<ProgressRing progress={{ done, total }} />);
  return Array.from(ring.querySelectorAll('circle'), (part) =>
    part.hasAttribute('data-done') ? 'x' : '-',
  ).join('');
}

it('zeigt bis 8 Punkte je Punkt einen Abschnitt, die erledigten zuerst', () => {
  expect(parts(0, 3)).toBe('---');
  expect(parts(1, 3)).toBe('x--');
  expect(parts(4, 4)).toBe('xxxx');
  expect(parts(7, 8)).toBe('xxxxxxx-');
});

it('zeigt ab 9 Punkten einen durchgehenden Bogen auf dem ganzen Ring', () => {
  expect(parts(9, 14)).toBe('-x');
  expect(parts(0, 9)).toBe('-');
});
