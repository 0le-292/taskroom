import { queryOptions } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';

import { authenticatedRequest } from './auth';
import { pb } from './pb';
import { undoMovePatch, type NewTask, type TaskBackend, type TaskPatch } from './taskActions';
import { doneListStart } from './workset';

/** Name der Collection, wie in `server/migrations`. */
export const tasksCollection = 'tasks';

export type TaskStatus = 'open' | 'done';
/** Availability (GLOSSARY.md): `planned` entfällt seit M2 (ADR 0003, Nachtrag). */
export type TaskAvailability = 'available' | 'waiting' | 'snoozed';

/** Die drei festen Areas in ihrer Reihenfolge (Spec M2, User Story 1). */
export const AREAS = ['work', 'personal', 'side_projects'] as const;
export type Area = (typeof AREAS)[number];

/** Name der Collection der Projects, wie in `server/migrations`. */
export const projectsCollection = 'projects';

/**
 * Bis zur neuen Farbauswahl in M8.6 bietet der Dialog diese sechs Farben an.
 * colorRoles.ts berechnet die Rollen für alle acht Werte von data-project-color.
 */
export const PROJECT_COLORS = ['blue', 'green', 'violet', 'amber', 'rose', 'teal'] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number] | 'orange' | 'lime';
export const PROJECT_NAME_MAX_LENGTH = 100;

/** Ein Project, wie der Server es liefert. */
export interface Project {
  id: string;
  owner: string;
  /** 1 bis 100 Zeichen, getrimmt. */
  name: string;
  /** Steht nach dem Anlegen fest. */
  area: Area;
  /** Ohne Angabe beim Anlegen vergibt der Server die nächste Farbe der Palette. */
  color: ProjectColor;
  symbol: string;
  hide_progress: boolean;
  created: string;
  updated: string;
}

/** Hoechstlaenge eines Titels (GLOSSARY.md, Title; server/migrations). */
export const TITLE_MAX_LENGTH = 500;

/** Eine Task, wie der Server sie liefert (Spec M1, Datenmodell; Vorgabe M2 in server/m2_*_test.go). */
export interface Task {
  id: string;
  owner: string;
  title: string;
  status: TaskStatus;
  availability: TaskAvailability;
  /** Leer: keine Area. Mit Project immer dessen Area (setzt der Server). */
  area: Area | '';
  /** ID des Project oder leer. */
  project: string;
  /** Wann die Task zuletzt in die Inbox kam; ordnet die Inbox. Setzt der Server. */
  inbox_at: string;
  /** Rückkehrtag `YYYY-MM-DD` (Europe/Berlin), nur bei `snoozed`, sonst leer. Setzt der Server. */
  snooze_date: string;
  /** Tag des Today mark `YYYY-MM-DD` (Europe/Berlin) oder leer. Setzt der Server. */
  today_mark: string;
  /** Note: reiner Text, 0 bis 20 000 Zeichen, so gespeichert, wie die App ihn sendet (Vorgabe M3). */
  note: string;
  /**
   * Due date `YYYY-MM-DD` (Europe/Berlin) oder leer. Die App sendet `today`, `tomorrow`, ein Datum
   * ab heute oder `""`; den Tag setzt der Server (Vorgabe M3, server/m3_due_date_test.go).
   */
  due_date: string;
  /** Leer, solange nicht erledigt. Setzt der Server. */
  completed_at: string;
  /** Leer, solange nicht im Trash. Setzt der Server. */
  deleted_at: string;
  created: string;
  updated: string;
}

/**
 * Liest den Arbeitsbestand (workset.ts): alle offenen Tasks, die der letzten 7 Tage erledigten und
 * alle im Trash. Inbox, Done list und Trash leitet die App daraus ab.
 */
export function fetchWorkset(now: Date = new Date()): Promise<Task[]> {
  return authenticatedRequest(() =>
    pb.collection(tasksCollection).getFullList<Task>({
      filter: pb.filter('status = "open" || deleted_at != "" || completed_at >= {:start}', {
        start: doneListStart(now),
      }),
      sort: '-created,-id',
    }),
  );
}

export const worksetQueryKey = ['tasks', 'workset'] as const;

function rolloverRefreshInterval(tasks: readonly Task[] | undefined): number | false {
  return tasks?.some(
    (task) =>
      task.status === 'open' &&
      task.deleted_at === '' &&
      (task.availability === 'snoozed' || task.today_mark !== ''),
  )
    ? 30_000
    : false;
}

export const worksetQuery = queryOptions({
  queryKey: worksetQueryKey,
  queryFn: () => fetchWorkset(),
  // Refresh while Berlin midnight can return a task or clear a visible Today mark.
  refetchInterval: (query) => rolloverRefreshInterval(query.state.data),
});

export const allDoneQuery = queryOptions({
  queryKey: ['tasks', 'all-done'],
  queryFn: ({ signal }): Promise<Task[]> =>
    authenticatedRequest(() =>
      pb.collection(tasksCollection).getFullList<Task>({
        filter: 'status = "done" && deleted_at = ""',
        sort: '-completed_at,-id',
        signal,
      }),
    ),
});

export const taskSearchQueryKey = ['tasks', 'search'] as const;

export function taskSearchQuery(term: string) {
  return queryOptions({
    queryKey: [...taskSearchQueryKey, term],
    queryFn: ({ signal }): Promise<Task[]> =>
      authenticatedRequest(async () => {
        const { items } = await pb.send<{ items: Task[] }>('/api/taskroom/search', {
          query: { q: term },
          signal,
        });
        return items;
      }),
    refetchInterval: (query) => rolloverRefreshInterval(query.state.data),
  });
}

export function taskQuery(id: string) {
  return queryOptions({
    queryKey: ['tasks', 'detail', id],
    queryFn: async () => {
      try {
        return await pbBackend.getOne(id);
      } catch (error) {
        if (error instanceof ClientResponseError && error.status === 404) return null;
        throw error;
      }
    },
  });
}

export const projectsQuery = queryOptions({
  queryKey: ['projects'],
  queryFn: () =>
    authenticatedRequest(() => pb.collection(projectsCollection).getFullList<Project>()),
});

export interface ProjectProgress {
  id: string;
  done: number;
  total: number;
}

export const projectProgressQuery = queryOptions({
  queryKey: ['projects', 'progress'],
  gcTime: 0,
  queryFn: ({ signal }) =>
    authenticatedRequest(async () => {
      const { projects } = await pb.send<{ projects: ProjectProgress[] }>(
        '/api/taskroom/project-progress',
        { signal, cache: 'no-store' },
      );
      return projects;
    }),
});

/** Checks every reference, including old completed Tasks outside the Workset and Tasks in Trash. */
export function projectHasTasks(projectId: string): Promise<boolean> {
  return authenticatedRequest(async () => {
    const { items } = await pb.collection(tasksCollection).getList<Task>(1, 1, {
      filter: pb.filter('project = {:projectId}', { projectId }),
      fields: 'id',
      skipTotal: true,
    });
    return items.length > 0;
  });
}

export class ProjectAlreadyCreatedError extends Error {
  readonly area: Area;

  constructor(area: Area) {
    super('Project already created in a different area');
    this.area = area;
  }
}

type ProjectDisplay = Partial<Pick<Project, 'color' | 'symbol' | 'hide_progress'>>;

export function createProject(
  id: string,
  name: string,
  area: Area,
  display: ProjectDisplay = {},
): Promise<Project> {
  return authenticatedRequest(async () => {
    const projects = pb.collection(projectsCollection);
    try {
      return await projects.create<Project>({ ...display, id, name, area, owner: currentUserId() });
    } catch (error) {
      // A lost response can leave the Project saved. The same ID keeps retries from duplicating it.
      const saved = await projects.getOne<Project>(id).catch(() => undefined);
      if (!saved) throw error;
      if (saved.area !== area) throw new ProjectAlreadyCreatedError(saved.area);
      const unchanged =
        saved.name === name &&
        (display.color === undefined || display.color === saved.color) &&
        (display.symbol === undefined || display.symbol === saved.symbol) &&
        (display.hide_progress === undefined || display.hide_progress === saved.hide_progress);
      return unchanged ? saved : projects.update<Project>(id, { ...display, name });
    }
  });
}

export function updateProject(
  id: string,
  change: Partial<Pick<Project, 'name'>> & ProjectDisplay,
): Promise<Project> {
  return authenticatedRequest(() => pb.collection(projectsCollection).update<Project>(id, change));
}

export function deleteProject(id: string): Promise<void> {
  return authenticatedRequest(async () => {
    try {
      await pb.collection(projectsCollection).delete(id);
    } catch (error) {
      // The Project may already be gone if the first response was lost.
      if (!(error instanceof ClientResponseError && error.status === 404)) throw error;
    }
  });
}

/** Browser senden über das Schließen der Seite hinaus höchstens 64 KiB. */
const KEEPALIVE_MAX_BYTES = 60_000;

/** Soll die Änderung das Schließen der Seite überleben? Nur die Note speichert beim Tippen. */
function outlivesPage(patch: TaskPatch): boolean {
  return (
    patch.note !== undefined &&
    new TextEncoder().encode(JSON.stringify(patch)).length <= KEEPALIVE_MAX_BYTES
  );
}

/** Die Schnittstelle fuer die Aktionen (taskActions.ts) ueber PocketBase. */
export const pbBackend: TaskBackend = {
  create: (data: NewTask, signal?: AbortSignal) =>
    authenticatedRequest(() =>
      pb
        .collection(tasksCollection)
        .create<Task>(
          { ...data, status: 'open', availability: 'available' },
          { signal: signal ?? null },
        ),
    ),
  getOne: (id: string, signal?: AbortSignal) =>
    authenticatedRequest(() =>
      pb.collection(tasksCollection).getOne<Task>(id, { signal: signal ?? null }),
    ),
  update: (id: string, patch: TaskPatch, signal?: AbortSignal) =>
    authenticatedRequest(() =>
      pb
        .collection(tasksCollection)
        .update<Task>(id, patch, { signal: signal ?? null, keepalive: outlivesPage(patch) }),
    ),
};

export function undoSavedMove(
  before: Task,
  saved: Task,
  signal?: AbortSignal,
): Promise<{ task: Task; applied: boolean }> {
  return authenticatedRequest(() =>
    pb.send(`/api/taskroom/tasks/${saved.id}/undo-move`, {
      method: 'POST',
      signal: signal ?? null,
      body: {
        availability: saved.availability,
        snooze_date: saved.snooze_date,
        inbox_at: saved.inbox_at,
        today_mark: undoMovePatch(before).today_mark,
      },
    }),
  );
}

/** Die ID des angemeldeten Nutzers, Eigentuemer neuer Tasks. */
export function currentUserId(): string {
  return pb.authStore.record?.id ?? '';
}
