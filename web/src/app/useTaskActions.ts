import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import { openGroupsOf } from '@/lib/blockers';
import { isUndoable, type TaskAction } from '@/lib/taskActions';
import { worksetQueryKey, type Task } from '@/lib/tasks';
import { withTask } from '@/lib/workset';

import { AreaFilterContext } from './areaFilter';
import { useBlockerContext } from './blockerContext';
import { saveNoteFirst } from './noteDraft';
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
    if (action === 'complete') saveNoteFirst(task.id);
    if (isUndoable(action)) {
      prepareInboxExit(task)();
    }
    void runAction(task.id, action);
  };
}

/** Use the original position, skipping neighbours that have since left the Inbox. */
export function useInboxExit(keepProjectTask = false): (task: Task) => () => void {
  const { blockedBy } = useBlockerContext();
  const navigate = useNavigate();
  const router = useRouter();
  const selectedId = useParams({ strict: false }).taskId;
  const areaFilter = useContext(AreaFilterContext);
  const { fromProject } = useSearch({ strict: false });

  return (task) => {
    const pathname = router.state.location.pathname;
    return () => {
      if (task.id === selectedId && pathname === router.state.location.pathname) {
        if (fromProject !== undefined) {
          if (!keepProjectTask) {
            void navigate({ to: '/projects/$projectId', params: { projectId: fromProject } });
          }
          return;
        }
        const tasks = queryClient.getQueryData<Task[]>(worksetQueryKey) ?? [];
        const { inbox } = openGroupsOf(withTask(tasks, task), blockedBy, areaFilter);
        const index = inbox.findIndex((item) => item.id === task.id);
        const nextId =
          isPhoneLayout() || index < 0 ? undefined : (inbox[index + 1] ?? inbox[index - 1])?.id;
        void (nextId === undefined
          ? navigate({ to: '/' })
          : navigate({ to: '/tasks/$taskId', params: { taskId: nextId } }));
      }
    };
  };
}

/** Only the open task waits before navigating. */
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
      const { history } = router;
      const origin = history.location;
      unsubscribe();
      exit();
      const destination = history.location;
      if (destination === origin) {
        // Beside a board there is no navigation to unmount the check.
        finish();
        return;
      }

      // A slow failure can undo our own navigation, never a later choice or edit.
      const activity = new AbortController();
      const stop = () => activity.abort();
      window.addEventListener('pointerdown', stop, { signal: activity.signal });
      window.addEventListener('keydown', stop, { signal: activity.signal });
      void saving.then((saved) => {
        if (!saved && !activity.signal.aborted && history.location === destination) {
          history.replace(origin.href);
        }
        stop();
      });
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
    saveNoteFirst(task.id);
    const saving = completeOpenTask(task.id, (undoing) => {
      if (pending.current !== finish) return;
      // Restore the label now, even when Undo is waiting behind a slow save.
      clearTimeout(timer);
      setPhase('undoing');
      void undoing.then(finish);
    });
    void saving.then((saved) => {
      if (!saved) finish();
    });
  }

  return { complete, checking: phase === 'checking', busy: phase !== undefined };
}
