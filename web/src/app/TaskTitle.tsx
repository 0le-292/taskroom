import { EditableText } from '@/components/EditableText';
import { t } from '@/i18n/en';
import { TITLE_MAX_LENGTH, type Task } from '@/lib/tasks';

/** Titel der Task view, umbenennbar ohne Speichern-Knopf (Spec M1, User Stories 11–13). */
export function TaskTitle({
  task,
  onRename,
}: {
  task: Task;
  /** Speichert und meldet, ob es geklappt hat. */
  onRename: (id: string, title: string) => Promise<boolean>;
}): React.JSX.Element {
  return (
    <EditableText
      id={task.id}
      text={task.title}
      label={t.task.rename(task.title)}
      maxLength={TITLE_MAX_LENGTH}
      className="task-title"
      containerClassName="task-title-heading"
      heading
      onRename={onRename}
    />
  );
}
