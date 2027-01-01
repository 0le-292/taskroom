import { useIsMutating } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import type { Project, Task } from '@/lib/tasks';

import { contextSaveKey } from './contextSaves';
import { BlockerChoices } from './TaskBlockers';
import { TaskChecklistProgress } from './TaskChecklist';
import { TaskDetails } from './TaskDetails';
import { DueDateChoices, DueDateLabel } from './TaskDueDate';
import { TaskProgressUpdates, type ProgressUpdateActions } from './TaskProgressUpdates';
import { RepeatChoices, type RepeatSetting } from './TaskRepeat';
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
  /** `Add`, solange die Auswahl der Blocker offen ist. */
  const [addBlocker, setAddBlocker] = useState<HTMLButtonElement>();
  function closeBlockerChoices(): void {
    setAddBlocker(undefined);
    requestAnimationFrame(() => addBlocker?.focus());
  }
  const [editing, setEditing] = useState<RepeatSetting | 'due'>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [progressActions, setProgressActions] = useState<ProgressUpdateActions>();
  const firstProgressAction = useRef<HTMLButtonElement>(null);
  const returnToProgress = useRef<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useIsMutating({ mutationKey: contextSaveKey(task.id) }) > 0;
  const valueId = useId();

  const firstChoice = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing) {
      firstChoice.current?.focus();
    } else {
      trigger.current?.focus();
      trigger.current = null;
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
  if (addBlocker)
    page = { title: t.blockers.by, testid: 'blocker-sheet', onClose: closeBlockerChoices };
  else if (editing) {
    page = {
      title: editing === 'due' ? t.dueDate.field : t.repeat[editing],
      testid: editing === 'due' ? 'due-date-sheet' : 'repeat-sheet',
      onClose: () => setEditing(undefined),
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
      fitVisualViewport
      preventDismiss={busy}
      preventSwipe={saving}
      onSwipe={onClose}
      onClose={page.onClose}
    >
      <div
        className="task-context-content"
        data-project-color={project?.color}
        hidden={addBlocker !== undefined || editing !== undefined || progressActions !== undefined}
      >
        <TaskDetails
          onAddBlocker={setAddBlocker}
          task={task}
          project={project}
          onOpenRepeat={(setting, button) => {
            trigger.current = button;
            setEditing(setting);
          }}
          dueDateControl={
            <button
              type="button"
              className="menu-item due-date-trigger"
              aria-haspopup="dialog"
              aria-label={t.dueDate.field}
              aria-describedby={valueId}
              onClick={(event) => {
                trigger.current = event.currentTarget;
                setEditing('due');
              }}
            >
              <DueDateLabel task={task} valueId={valueId} />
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
            data-danger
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
      {editing && editing !== 'due' ? (
        <RepeatChoices
          setting={editing}
          task={task}
          busy={busy}
          firstChoiceRef={firstChoice}
          onBusyChange={setBusy}
          onSaved={() => setEditing(undefined)}
        />
      ) : null}
      {editing === 'due' ? (
        <DueDateChoices
          task={task}
          busy={busy}
          firstChoiceRef={firstChoice}
          onBusyChange={setBusy}
          onSaved={() => setEditing(undefined)}
        />
      ) : null}
      {addBlocker ? (
        <BlockerChoices
          task={task}
          busy={busy}
          onBusyChange={setBusy}
          onSaved={closeBlockerChoices}
        />
      ) : null}
      <ToastBar inContextSheet />
    </ActionSheet>
  );
}
