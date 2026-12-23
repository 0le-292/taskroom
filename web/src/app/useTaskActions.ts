import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useContext, useSyncExternalStore } from 'react';

import { openGroupsOf } from '@/lib/blockers';
import { isUndoable, type TaskAction } from '@/lib/taskActions';
import { worksetQueryKey, type Task } from '@/lib/tasks';

import { AreaFilterContext } from './areaFilter';
import { useBlockerContext } from './blockerContext';
import { queryClient } from './queryClient';
import { runAction } from './taskCommands';

/** Handy-Anordnung unter 900 px (Spec M1, Entscheidungen zur Umsetzung). */
export const phoneQuery = '(max-width: 899px)';

export function isPhoneLayout(): boolean {
  return window.matchMedia(phoneQuery).matches;
}

function subscribeToPhoneLayout(onChange: () => void): () => void {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribeToPhoneLayout, isPhoneLayout);
}

/**
 * Aktionen an einer Task samt Navigation (Spec M1, User Story 17): Verlaesst die geoeffnete Task
 * die Inbox (Complete, Delete), springt die Ansicht am PC zur naechsten Task der Inbox, am iPhone
 * zurueck zum Startbildschirm.
 */
export function useTaskActions(): (task: Task, action: TaskAction) => void {
  const prepareInboxExit = useInboxExit();
  return (task, action) => {
    if (isUndoable(action)) {
      prepareInboxExit(task)();
    }
    void runAction(task.id, action);
  };
}

/** Wählt das Ziel, solange die Task noch in der Inbox steht. */
export function useInboxExit(keepProjectTask = false): (task: Task) => () => void {
  const { blockedBy } = useBlockerContext();
  const navigate = useNavigate();
  const router = useRouter();
  const selectedId = useParams({ strict: false }).taskId;
  const areaFilter = useContext(AreaFilterContext);
  const { fromProject } = useSearch({ strict: false });

  return (task) => {
    const pathname = router.state.location.pathname;
    const tasks = queryClient.getQueryData<Task[]>(worksetQueryKey) ?? [];
    const { inbox } = openGroupsOf(tasks, blockedBy, areaFilter);
    const index = inbox.findIndex((item) => item.id === task.id);
    const next = index === -1 ? undefined : (inbox[index + 1] ?? inbox[index - 1]);

    return () => {
      if (task.id === selectedId && pathname === router.state.location.pathname) {
        if (fromProject !== undefined) {
          if (!keepProjectTask) {
            void navigate({ to: '/projects/$projectId', params: { projectId: fromProject } });
          }
          return;
        }
        const nextId = isPhoneLayout() ? undefined : next?.id;
        void (nextId === undefined
          ? navigate({ to: '/' })
          : navigate({ to: '/tasks/$taskId', params: { taskId: nextId } }));
      }
    };
  };
}
