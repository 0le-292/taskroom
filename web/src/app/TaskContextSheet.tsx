import { useEffect, useId, useRef, useState } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import type { Project, Task } from '@/lib/tasks';

import { BlockerChoices } from './TaskBlockers';
import { TaskChecklistProgress } from './TaskChecklist';
import { TaskDetails } from './TaskDetails';
import { DueDateChoices, DueDateLabel } from './TaskDueDate';
import { TaskProgressUpdates, type ProgressUpdateActions } from './TaskProgressUpdates';
import { ToastBar } from './ToastBar';

/** Context sheet (GLOSSARY.md): am iPhone, was am PC im Inspector unter der Aktionszeile steht. */
export function TaskContextSheet({
  task,
  project,
  onClose,
  onShowChecklist,
}: {
  task: Task;
  project: Project | undefined;
  onClose: () => void;
  onShowChecklist: () => void;
}): React.JSX.Element {
  const [picker, setPicker] = useState<HTMLButtonElement>();
  function closePicker() {
    setPicker(undefined);
    requestAnimationFrame(() => picker?.focus());
  }
  const [editing, setEditing] = useState(false);
  const [progressActions, setProgressActions] = useState<ProgressUpdateActions>();
  const firstProgressAction = useRef<HTMLButtonElement>(null);
  const returnToProgress = useRef<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const valueId = useId();
  const dueDateTrigger = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const openedDueDate = useRef(false);

  useEffect(() => {
    if (editing) {
      firstChoice.current?.focus();
    } else if (openedDueDate.current) {
      dueDateTrigger.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (progressActions) {
      firstProgressAction.current?.focus();
    } else {
      returnToProgress.current?.();
      returnToProgress.current = null;
    }
  }, [progressActions]);

  function closeProgressActions(): void {
    returnToProgress.current = () => progressActions?.trigger.focus();
    setProgressActions(undefined);
  }

  let page = { title: t.inspector.title as string, testid: 'context-sheet', onClose };
  if (picker) page = { title: t.blockers.by, testid: 'blocker-sheet', onClose: closePicker };
  else if (editing) {
    page = {
      title: t.dueDate.field,
      testid: 'due-date-sheet',
      onClose: () => setEditing(false),
    };
  } else if (progressActions) {
    page = {
      title: t.progressUpdates.more,
      testid: 'progress-update-actions',
      onClose: closeProgressActions,
    };
  }

  return (
    <ActionSheet
      title={page.title}
      testid={page.testid}
      preventDismiss={busy}
      onClose={page.onClose}
    >
      <div hidden={!!picker || editing || progressActions !== undefined}>
        <TaskDetails
          onPick={setPicker}
          task={task}
          project={project}
          dueDateControl={
            <button
              ref={dueDateTrigger}
              type="button"
              className="menu-item"
              aria-haspopup="dialog"
              aria-label={t.dueDate.field}
              aria-describedby={valueId}
              onClick={() => {
                openedDueDate.current = true;
                setEditing(true);
              }}
            >
              <DueDateLabel value={task.due_date} valueId={valueId} />
            </button>
          }
        />
        <TaskProgressUpdates taskId={task.id} onOpenActions={setProgressActions} />
        <TaskChecklistProgress taskId={task.id} onShow={onShowChecklist} />
      </div>
      {progressActions ? (
        <>
          <button
            ref={firstProgressAction}
            type="button"
            className="menu-item"
            onClick={() => {
              setProgressActions(undefined);
              progressActions.edit();
            }}
          >
            <Icon name="pencil" />
            {t.progressUpdates.edit}
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              returnToProgress.current = progressActions.focusSection;
              setProgressActions(undefined);
              progressActions.remove();
            }}
          >
            <Icon name="trash" />
            {t.task.delete}
          </button>
        </>
      ) : null}
      {editing ? (
        <DueDateChoices
          task={task}
          busy={busy}
          firstChoiceRef={firstChoice}
          onBusyChange={setBusy}
          onSaved={() => setEditing(false)}
        />
      ) : null}
      {picker ? (
        <BlockerChoices task={task} busy={busy} onBusyChange={setBusy} onSaved={closePicker} />
      ) : null}
      <ToastBar inContextSheet />
    </ActionSheet>
  );
}
