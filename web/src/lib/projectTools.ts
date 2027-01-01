import type { Board, BoardData } from './boards';
import type { Matrix, MatrixData } from './matrix';
import { oldestFirst } from './order';
import type { Task } from './tasks';
import type { Timeline, TimelineData } from './timeline';

/**
 * Was für alle Project tools gleich ist (Spec M10, Stories 1 bis 4; GLOSSARY.md, Project tool): die Reiter, der Hinweis vor
 * einem Umzug und das Menü `+`. Jede Art lädt für sich. Ist eine noch nicht geladen (`undefined`), fehlen nur ihre Reiter.
 */
export interface ProjectToolData {
  boards: BoardData | undefined;
  matrices: MatrixData | undefined;
  timelines: TimelineData | undefined;
}

export type ProjectTool =
  | { kind: 'board'; tool: Board }
  | { kind: 'timeline'; tool: Timeline }
  | { kind: 'matrix'; tool: Matrix };

export type ProjectToolKind = ProjectTool['kind'];
function toolsOf(data: ProjectToolData, projectId: string): ProjectTool[] {
  return [
    ...(data.boards?.boards ?? []).map((tool): ProjectTool => ({ kind: 'board', tool })),
    ...(data.timelines?.timelines ?? []).map((tool): ProjectTool => ({ kind: 'timeline', tool })),
    ...(data.matrices?.matrices ?? []).map((tool): ProjectTool => ({ kind: 'matrix', tool })),
  ]
    .filter(({ tool }) => tool.project === projectId)
    .sort((a, b) => oldestFirst(a.tool, b.tool));
}
/** Die Reiter nach `List`: in der Reihenfolge des Anlegens, gleich welcher Art, bei gleicher Zeit nach `id`. */
export function projectToolsOf(data: ProjectToolData, projectId: string): ProjectTool[] {
  return toolsOf(data, projectId);
}

/**
 * Die Werkzeuge, auf denen eine Task bei einem Move in dieses Project (`''`: in keines) ihren Platz oder ihre Period verliert, für
 * den Hinweis davor, in der Reihenfolge der Reiter. Keine, wenn das Project gleich bleibt.
 */
export function toolsLeftByMove(
  data: ProjectToolData,
  task: Task,
  projectId: string,
): ProjectTool[] {
  if (task.project === projectId) return [];
  return toolsOf(data, task.project).filter(({ kind, tool }) => {
    if (kind === 'board')
      return data.boards?.cards.some((c) => c.board === tool.id && c.task === task.id);
    if (kind === 'matrix')
      return data.matrices?.cards.some((c) => c.matrix === tool.id && c.task === task.id);
    return data.timelines?.periods.some((p) => p.timeline === tool.id && p.task === task.id);
  });
}

/**
 * Was das Menü `+` in einem Project anbietet, in dieser Reihenfolge: Board, Timeline, Matrix. Timeline fehlt, wenn es schon eine
 * gibt oder das noch nicht bekannt ist. Kommt mit M10.3 (#143), die Tests dazu stehen in timeline.test.ts.
 */
export function newToolKindsOf(data: ProjectToolData, projectId: string): ProjectToolKind[] {
  const taken = data.timelines?.timelines.some((t) => t.project === projectId) ?? true;
  return taken ? ['board', 'matrix'] : ['board', 'timeline', 'matrix'];
}
