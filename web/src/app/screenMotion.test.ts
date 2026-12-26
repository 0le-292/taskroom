import { expect, it } from 'vitest';

import { nextScreen, type Screen } from './screenMotion';

const start: Screen = { pathname: '/', motion: undefined };
const go = (from: Screen, pathname: string, own = true): Screen => nextScreen(from, pathname, own);

it('bewegt beim Laden nichts', () => {
  expect(go(start, '/')).toBe(start);
});

it('geht zu einer Task vorwärts und zur Liste zurück', () => {
  const task = go(start, '/tasks/a');
  expect(task.motion).toBe('forward');
  expect(go(task, '/').motion).toBe('back');
});

it('kennt den Weg über Projects', () => {
  const projects = go(start, '/projects');
  const project = go(projects, '/projects/p');
  const task = go(project, '/tasks/a');
  expect([projects, project, task].map(({ motion }) => motion)).toEqual([
    'forward',
    'forward',
    'forward',
  ]);
  expect(go(task, '/projects/p').motion).toBe('back');
});

it('überlässt dem Browser seine eigene Zurück-Geste', () => {
  expect(go(go(start, '/tasks/a'), '/', false).motion).toBeUndefined();
});
