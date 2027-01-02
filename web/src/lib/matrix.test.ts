import { describe, expect, it } from 'vitest';

import { at, done, snoozed, task, tool, trashed, waiting } from './m10.fixtures';
import {
  matrixChoicesOf,
  matrixPlacesOf,
  matrixQuadrantsOf,
  type MatrixCard,
  type MatrixData,
  type Quadrant,
} from './matrix';
import type { Task } from './tasks';

// Vorgabe M10 (Issue #141) für #142: was die App aus einer Matrix ableitet (Spec M10, Stories 19 bis 23; DESIGN.md 8.9).

function card(matrix: string, taskId: string, quadrant: Quadrant, position: number): MatrixCard {
  return {
    id: `${matrix}:${taskId}`,
    owner: 'u1',
    matrix,
    task: taskId,
    quadrant,
    position,
    created: at(1),
    updated: at(1),
  };
}

/** Zwei Matrizen in p1 und eine in p2. Die später angelegte kommt absichtlich zuerst an. */
function matrices(...cards: MatrixCard[]): MatrixData {
  return {
    matrices: [tool('Einkauf', 5), tool('Prioritäten', 2), tool('Netz', 1, 'p2')],
    cards,
  };
}

/** Die Titel je Feld, so wie die Matrix zu sehen ist. */
function shown(data: MatrixData | undefined, tasks: readonly Task[], id = 'Prioritäten') {
  return matrixQuadrantsOf(data, tasks, id).map(({ quadrant, cards }) => [
    quadrant,
    ...cards.map(({ task: { title } }) => title),
  ]);
}

describe('matrixQuadrantsOf', () => {
  it('zeigt immer vier Felder in fester Reihenfolge, auch leer', () => {
    expect(shown(matrices(), [])).toEqual([
      ['do_first'],
      ['plan'],
      ['squeeze_in'],
      ['maybe_never'],
    ]);
  });

  it('ordnet die Cards in jedem Feld nach position', () => {
    const data = matrices(
      card('Prioritäten', 'c', 'plan', 3),
      card('Prioritäten', 'd', 'do_first', 2.5),
      card('Prioritäten', 'a', 'plan', -1),
      card('Prioritäten', 'b', 'plan', 2),
      card('Einkauf', 'e', 'plan', 0),
    );
    const tasks = ['a', 'b', 'c', 'd', 'e'].map((id) => task(id));
    expect(shown(data, tasks)).toEqual([
      ['do_first', 'd'],
      ['plan', 'a', 'b', 'c'],
      ['squeeze_in'],
      ['maybe_never'],
    ]);
  });

  it('zeigt eine erledigte nicht und nach Reopen wieder an ihrem Platz', () => {
    const data = matrices(
      card('Prioritäten', 'a', 'plan', 1),
      card('Prioritäten', 'b', 'plan', 2),
      card('Prioritäten', 'c', 'plan', 3),
    );
    const others = [task('a'), task('c')];
    expect(shown(data, [...others, task('b', 1, done)])[1]).toEqual(['plan', 'a', 'c']);
    expect(shown(data, [...others, task('b', 1, trashed)])[1]).toEqual(['plan', 'a', 'c']);
    expect(shown(data, [...others, task('b')])[1]).toEqual(['plan', 'a', 'b', 'c']);
  });

  it('zeigt auch wartende und zurückgestellte', () => {
    const data = matrices(
      card('Prioritäten', 'w', 'squeeze_in', 1),
      card('Prioritäten', 's', 'maybe_never', 2),
    );
    expect(shown(data, [task('w', 1, waiting), task('s', 1, snoozed)]).slice(2)).toEqual([
      ['squeeze_in', 'w'],
      ['maybe_never', 's'],
    ]);
  });

  it('lässt weg, was noch nicht geladen ist oder in einem anderen Project liegt', () => {
    const data = matrices(
      card('Prioritäten', 'unbekannt', 'plan', 1),
      card('Prioritäten', 'umgezogen', 'plan', 2),
    );
    expect(shown(data, [task('umgezogen', 1, { project: 'p2' })])[1]).toEqual(['plan']);
  });

  it('ist ohne Daten und für eine gelöschte Matrix leer', () => {
    expect(matrixQuadrantsOf(undefined, [], 'Prioritäten')).toEqual([]);
    expect(matrixQuadrantsOf(matrices(), [], 'gelöscht')).toEqual([]);
  });
});

describe('matrixPlacesOf', () => {
  const data = matrices(
    card('Einkauf', 'a', 'do_first', 1),
    card('Prioritäten', 'a', 'plan', 1),
    card('Prioritäten', 'b', 'maybe_never', 2),
  );
  const places = (value: Task) =>
    matrixPlacesOf(data, value).map(({ matrix, quadrant }) => `${matrix.name} · ${quadrant}`);

  it('nennt je Matrix das Feld, früher angelegte zuerst', () => {
    expect(places(task('a'))).toEqual(['Prioritäten · plan', 'Einkauf · do_first']);
    expect(places(task('b', 1, waiting))).toEqual(['Prioritäten · maybe_never']);
    expect(places(task('c'))).toEqual([]);
  });

  it('nennt nichts für erledigte, umgezogene und ohne Daten', () => {
    expect(places(task('a', 1, done))).toEqual([]);
    expect(places(task('a', 1, { project: 'p2' }))).toEqual([]);
    expect(matrixPlacesOf(undefined, task('a'))).toEqual([]);
  });
});

describe('matrixChoicesOf', () => {
  const tasks = [
    task('ohne Project', 1, { project: '' }),
    task('Regale aufbauen', 6),
    task('Regale aussuchen', 4),
    task('liegt schon drauf', 2),
    task('erledigt', 2, done),
    task('im Trash', 2, trashed),
    task('anderes Project', 2, { project: 'p2' }),
    task('wartet', 5, waiting),
  ];
  const data = matrices(
    card('Prioritäten', 'liegt schon drauf', 'plan', 1),
    card('Einkauf', 'Regale aufbauen', 'plan', 1),
  );
  const choices = (search: string) =>
    matrixChoicesOf(data, tasks, 'Prioritäten', search).map(({ title }) => title);

  it('bietet offene Tasks des Project an, danach die ohne, je früher angelegt zuerst', () => {
    expect(choices('')).toEqual(['Regale aussuchen', 'wartet', 'Regale aufbauen', 'ohne Project']);
  });

  it('engt mit dem Suchtext ein', () => {
    expect(choices('  REGALE a')).toEqual(['Regale aussuchen', 'Regale aufbauen']);
    expect(choices('gibt es nicht')).toEqual([]);
  });

  it('ist ohne Daten und für eine gelöschte Matrix leer', () => {
    expect(matrixChoicesOf(undefined, tasks, 'Prioritäten', '')).toEqual([]);
    expect(matrixChoicesOf(data, tasks, 'gelöscht', '')).toEqual([]);
  });
});
