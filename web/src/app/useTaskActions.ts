import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import { openGroupsOf } from '@/lib/blockers';
import { isUndoable, type TaskAction } from '@/lib/taskActions';
import { worksetQueryKey, type Task } from '@/lib/tasks';

import { AreaFilterContext } from './areaFilter';
import { useBlockerContext } from './blockerContext';
import { duration } from './pressFeedback';
import { queryClient } from './queryClient';
import { completeOpenTask, runAction } from './taskCommands';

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

/** Only the open task waits before navigating. Choose the next task before saving. */
export function useCompleteTask(task: Task) {
  const prepareExit = useInboxExit();
  const router = useRouter();
  const [phase, setPhase] = useState<'checking' | 'undoing'>();
  const pending = useRef<() => void>(undefined);
  useLayoutEffect(() => () => pending.current?.(), [task.id]);

  function complete() {
    if (pending.current) return;
    const exit = prepareExit(task);
    const unsubscribe = router.subscribe('onBeforeNavigate', finish);
    const timer = setTimeout(() => {
      finish();
      exit();
    }, duration('--duration-complete-hold'));

    function finish() {
      // A late save or Undo for a previous task must not interrupt this one.
      if (pending.current !== finish) return;
      clearTimeout(timer);
      unsubscribe();
      pending.current = undefined;
      setPhase(undefined);
    }

    pending.current = finish;
    setPhase('checking');
    void completeOpenTask(task.id, (undoing) => {
      if (!undoing) return finish();
      if (pending.current !== finish) return;
      // Restore the label now, even when Undo is waiting behind a slow save.
      clearTimeout(timer);
      setPhase('undoing');
      void undoing.then(finish);
    });
  }

  return { complete, checking: phase === 'checking', busy: phase !== undefined };
}
