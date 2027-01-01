import type { Board, BoardData } from './boards';
import type { Matrix, MatrixData } from './matrix';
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

// Vorgabe M10 (Issue #141): die Tests legen das Verhalten fest. Die Reiter und den Umzug setzt M10.2 (#142) um, newToolKindsOf M10.3
// (#143).

function notImplemented(...args: unknown[]): never {
  throw new Error('noch nicht umgesetzt (M10)', { cause: args });
}

/** Die Reiter nach `List`: in der Reihenfolge des Anlegens, gleich welcher Art, bei gleicher Zeit nach `id`. */
export function projectToolsOf(data: ProjectToolData, projectId: string): ProjectTool[] {
  const tools: ProjectTool[] = [
    ...(data.boards?.boards ?? []).map((tool) => ({ kind: 'board' as const, tool })),
    ...(data.matrices?.matrices ?? []).map((tool) => ({ kind: 'matrix' as const, tool })),
    ...(data.timelines?.timelines ?? []).map((tool) => ({ kind: 'timeline' as const, tool })),
  ];
  return tools
    .filter(({ tool }) => tool.project === projectId)
    .sort(
      ({ tool: a }, { tool: b }) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id),
    );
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
  return projectToolsOf(data, task.project).filter(({ kind, tool }) => {
    switch (kind) {
      case 'board':
        return data.boards?.cards.some((c) => c.task === task.id && c.board === tool.id);
      case 'matrix':
        return data.matrices?.cards.some((c) => c.task === task.id && c.matrix === tool.id);
      case 'timeline':
        return data.timelines?.periods.some((p) => p.task === task.id && p.timeline === tool.id);
    }
  });
}

/**
 * Was das Menü `+` in einem Project anbietet, in dieser Reihenfolge: Board, Timeline, Matrix. Timeline fehlt, wenn es schon eine
 * gibt oder das noch nicht bekannt ist. Kommt mit M10.3 (#143), die Tests dazu stehen in timeline.test.ts.
 */
export function newToolKindsOf(data: ProjectToolData, projectId: string): ProjectToolKind[] {
  return notImplemented(data, projectId);
}
