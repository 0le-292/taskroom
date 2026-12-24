import type { ReactNode } from 'react';

import { DisclosureSection } from '@/components/DisclosureSection';
import { t } from '@/i18n/en';
import type { Project, Task } from '@/lib/tasks';

import { TaskBlockers } from './TaskBlockers';
import { DueDateMenu } from './TaskDueDate';

export function TaskDetails({
  task,
  project,
  dueDateControl,
  onAddBlocker,
}: {
  task: Task;
  project: Project | undefined;
  onAddBlocker?: (trigger: HTMLButtonElement) => void;
  dueDateControl?: ReactNode;
}): React.JSX.Element {
  return (
    <DisclosureSection variant="context" className="task-details" title={t.details.title}>
      {task.area || project ? (
        <dl className="task-details-assignment">
          {task.area ? (
            <div data-area={task.area}>
              <dt>{t.details.area}</dt>
              <dd>
                <span className="color-dot" aria-hidden="true" />
                {t.areaFilter.options[task.area]}
              </dd>
            </div>
          ) : null}
          {project ? (
            <div>
              <dt>{t.details.project}</dt>
              <dd>
                <span
                  className="color-dot"
                  style={{ backgroundColor: `var(--project-${project.color})` }}
                  aria-hidden="true"
                />
                {project.name}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {dueDateControl ?? <DueDateMenu task={task} />}
      {task.project ? <TaskBlockers task={task} onAddBlocker={onAddBlocker} /> : null}
    </DisclosureSection>
  );
}
