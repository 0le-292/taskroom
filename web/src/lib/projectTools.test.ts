import { describe, expect, it } from 'vitest';

import { at, task, tool } from './m10.fixtures';
import {
  projectToolsOf,
  toolsLeftByMove,
  type ProjectTool,
  type ProjectToolData,
} from './projectTools';

// Vorgabe M10 (Issue #141) für #142: Reiter und Umzug über alle Arten von Werkzeugen (Spec M10, Stories 3 und „Was mit Period
// und Platz passiert“). Die Timeline gehört schon dazu, auch wenn die App ihre Daten erst mit #143 lädt. Was das Menü `+` anbietet,
// steht in timeline.test.ts.

const stamps = { owner: 'u1', created: at(1), updated: at(1) };

const data: ProjectToolData = {
  boards: {
    boards: [tool('Umbau', 4), tool('Einkauf', 1), tool('Netzplan', 2, 'p2')],
    columns: [],
    cards: [
      { ...stamps, id: 'c1', board: 'Umbau', task: 'a', column: 'x', position: 1 },
      { ...stamps, id: 'c2', board: 'Einkauf', task: 'b', column: 'x', position: 1 },
    ],
  },
  matrices: {
    matrices: [tool('Ideen', 6), tool('Prioritäten', 2)],
    cards: [
      { ...stamps, id: 'm1', matrix: 'Ideen', task: 'a', quadrant: 'plan', position: 1 },
      { ...stamps, id: 'm2', matrix: 'Prioritäten', task: 'b', quadrant: 'plan', position: 1 },
    ],
  },
  timelines: {
    timelines: [tool('Ablauf', 3), tool('Netz', 1, 'p2')],
    periods: [
      {
        ...stamps,
        id: 'z1',
        timeline: 'Ablauf',
        task: 'a',
        starts_on: '2027-01-14',
        ends_on: '2027-01-16',
      },
    ],
  },
};

const names = (tools: ProjectTool[]) => tools.map(({ kind, tool: { name } }) => `${kind} ${name}`);

describe('projectToolsOf', () => {
  it('zeigt alle Arten in der Reihenfolge, in der sie angelegt wurden', () => {
    expect(names(projectToolsOf(data, 'p1'))).toEqual([
      'board Einkauf',
      'matrix Prioritäten',
      'timeline Ablauf',
      'board Umbau',
      'matrix Ideen',
    ]);
    expect(names(projectToolsOf(data, 'p2'))).toEqual(['timeline Netz', 'board Netzplan']);
    expect(projectToolsOf(data, 'p3')).toEqual([]);
  });

  it('entscheidet bei gleicher Zeit nach id, damit jedes Gerät dasselbe zeigt', () => {
    const same: ProjectToolData = {
      boards: { boards: [tool('c'), tool('a')], columns: [], cards: [] },
      matrices: { matrices: [tool('b')], cards: [] },
      timelines: { timelines: [tool('0')], periods: [] },
    };
    expect(names(projectToolsOf(same, 'p1'))).toEqual([
      'timeline 0',
      'board a',
      'matrix b',
      'board c',
    ]);
  });

  it('zeigt, was schon geladen ist', () => {
    expect(names(projectToolsOf({ ...data, matrices: undefined }, 'p1'))).toEqual([
      'board Einkauf',
      'timeline Ablauf',
      'board Umbau',
    ]);
    const nothing = { boards: undefined, matrices: undefined, timelines: undefined };
    expect(projectToolsOf(nothing, 'p1')).toEqual([]);
  });
});

describe('toolsLeftByMove', () => {
  it('nennt jedes Werkzeug, auf dem ein Platz oder eine Period verloren geht', () => {
    expect(names(toolsLeftByMove(data, task('a'), 'p2'))).toEqual([
      'timeline Ablauf',
      'board Umbau',
      'matrix Ideen',
    ]);
    expect(names(toolsLeftByMove(data, task('b'), ''))).toEqual([
      'board Einkauf',
      'matrix Prioritäten',
    ]);
  });

  it('nennt nichts, wenn nichts verloren geht', () => {
    expect(toolsLeftByMove(data, task('a'), 'p1')).toEqual([]);
    expect(toolsLeftByMove(data, task('c'), 'p2')).toEqual([]);
    expect(toolsLeftByMove(data, task('a', 1, { project: '' }), 'p1')).toEqual([]);
  });
});
