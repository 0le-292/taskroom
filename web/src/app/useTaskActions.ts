import { useNavigate, useParams } from '@tanstack/react-router';

import { isUndoable, type TaskAction } from '@/lib/taskActions';
import { inboxOf } from '@/lib/workset';

import { queryClient } from './queryClient';
import { runAction } from './taskCommands';
import { worksetQueryKey, type Task } from '@/lib/tasks';

/** Handy-Anordnung unter 900 px (Spec M1, Entscheidungen zur Umsetzung). */
export const phoneQuery = '(max-width: 899px)';

export function isPhoneLayout(): boolean {
  return window.matchMedia(phoneQuery).matches;
}

/**
 * Aktionen an einer Task samt Navigation (Spec M1, User Story 17): Verlaesst die geoeffnete Task
 * die Inbox (Complete, Delete), springt die Ansicht am PC zur naechsten Task der Inbox, am iPhone
 * zurueck zum Startbildschirm.
 */
export function useTaskActions(): (task: Task, action: TaskAction) => void {
  const navigate = useNavigate();
  const selectedId = useParams({ strict: false }).taskId;

  return (task, action) => {
    // Complete und Delete nehmen die Task aus der Inbox.
    if (isUndoable(action) && task.id === selectedId) {
      if (isPhoneLayout()) {
        void navigate({ to: '/' });
      } else {
        const inbox = inboxOf(queryClient.getQueryData<Task[]>(worksetQueryKey) ?? [], new Date());
        const index = inbox.findIndex((item) => item.id === task.id);
        const next = index === -1 ? undefined : (inbox[index + 1] ?? inbox[index - 1]);
        void (next === undefined
          ? navigate({ to: '/' })
          : navigate({ to: '/tasks/$taskId', params: { taskId: next.id } }));
      }
    }
    void runAction(task.id, action);
  };
}
