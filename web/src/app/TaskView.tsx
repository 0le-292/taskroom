import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';

import { Icon, type IconName } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { worksetQuery, type Task } from '@/lib/tasks';

import { MoveButton } from './MoveTask';
import { renameTask } from './taskCommands';
import { TaskTitle } from './TaskTitle';
import { TodayMarkButton } from './TodayMarkButton';
import { useTaskActions } from './useTaskActions';

/**
 * Task view (GLOSSARY.md) der ausgewaehlten Task. Am PC mit schwebendem Inspector rechts, am iPhone
 * als eigener Bildschirm mit Zurueck, Menue (…) oben und Action bar unten. In M1 nur Titel und
 * die Knoepfe, die funktionieren.
 */
export function TaskView(): React.JSX.Element {
  const { taskId } = useParams({ from: '/app/tasks/$taskId' });
  const workset = useQuery(worksetQuery);
  const task = workset.data?.find((item) => item.id === taskId);

  return (
    <main className="task-view">
      <header className="task-topbar">
        <Link to="/" className="icon-button" aria-label={t.task.back}>
          <Icon name="chevronLeft" />
        </Link>
        {task?.deleted_at === '' ? <TaskMenu task={task} /> : null}
      </header>

      {task === undefined ? (
        workset.isPending ? null : (
          <p className="task-view-quiet">{t.task.notFound}</p>
        )
      ) : (
        <>
          <div className="task-body">
            {task.deleted_at === '' ? (
              <TaskTitle key={task.id} task={task} onRename={renameTask} />
            ) : (
              <>
                {/* Im Trash nur lesbar; zurueck kommt sie ueber Restore oder Undo. */}
                <h1 className="task-title-heading">
                  <span className="task-title">{task.title}</span>
                </h1>
                <p className="task-view-quiet">{t.task.inTrash}</p>
              </>
            )}
          </div>
          {task.deleted_at === '' ? (
            <>
              <Inspector task={task} />
              <ActionBar task={task} />
            </>
          ) : null}
        </>
      )}
    </main>
  );
}

function StatusPill({ task }: { task: Task }): React.JSX.Element {
  const done = task.status === 'done';
  const availabilityIcon: Record<Task['availability'], IconName> = {
    available: 'circle',
    waiting: 'hourglass',
    snoozed: 'clock',
  };
  const label = done
    ? t.task.done
    : {
        available: t.task.open,
        waiting: t.move.waiting,
        snoozed: t.move.snoozed,
      }[task.availability];
  return (
    <span className="status-pill" data-status={task.status}>
      <Icon name={done ? 'circleCheck' : availabilityIcon[task.availability]} />
      <span>{label}</span>
    </span>
  );
}

function TaskStatus({ task }: { task: Task }): React.JSX.Element {
  return (
    <div className="task-status">
      <StatusPill task={task} />
      <TodayMarkButton task={task} />
    </div>
  );
}

/** Hauptknopf: Complete bei offener, Reopen bei erledigter Task (User Stories 16 und 20). */
function PrimaryAction({ task }: { task: Task }): React.JSX.Element {
  const act = useTaskActions();
  if (task.status === 'done') {
    return (
      <button type="button" className="button button-quiet" onClick={() => act(task, 'reopen')}>
        <Icon name="restore" />
        <span>{t.task.reopen}</span>
      </button>
    );
  }
  return (
    <button type="button" className="button button-primary" onClick={() => act(task, 'complete')}>
      <Icon name="check" />
      <span>{t.task.complete}</span>
    </button>
  );
}

function TaskMenu({ task }: { task: Task }): React.JSX.Element {
  const act = useTaskActions();
  return (
    <Menu
      align="end"
      triggerClassName="icon-button"
      triggerLabel={t.task.more}
      trigger={<Icon name="more" />}
    >
      {(close) => (
        <MenuItem
          icon={<Icon name="trash" />}
          label={t.task.delete}
          onSelect={() => {
            close();
            act(task, 'delete');
          }}
        />
      )}
    </Menu>
  );
}

/** Inspector (GLOSSARY.md), Beschriftung "Context": Status und Aktionen, schwebend am PC. */
function Inspector({ task }: { task: Task }): React.JSX.Element {
  return (
    <aside className="inspector" aria-labelledby="inspector-title">
      <header className="inspector-header">
        <h2 id="inspector-title" className="inspector-title">
          {t.inspector.title}
        </h2>
        <TaskMenu task={task} />
      </header>
      <TaskStatus task={task} />
      <div className="task-actions">
        <PrimaryAction task={task} />
        {task.status === 'open' ? (
          <MoveButton key={task.id} task={task} placement="inspector" />
        ) : null}
      </div>
    </aside>
  );
}

/** Action bar (GLOSSARY.md): Status und Complete bzw. Reopen am unteren Rand am iPhone. */
function ActionBar({ task }: { task: Task }): React.JSX.Element {
  return (
    <div className="action-bar">
      <TaskStatus task={task} />
      <div className="task-actions" data-with-move={task.status === 'open' || undefined}>
        {task.status === 'open' ? (
          <MoveButton key={task.id} task={task} placement="action-bar" />
        ) : null}
        <PrimaryAction task={task} />
      </div>
    </div>
  );
}
