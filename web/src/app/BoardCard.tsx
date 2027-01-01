import { Link } from '@tanstack/react-router';
import { useCallback, useContext, useLayoutEffect, useRef } from 'react';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { ProgressBar } from '@/components/ProgressBar';
import { playMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import { blockedLabel } from '@/lib/blockers';
import type { BoardColumn, Card } from '@/lib/boards';
import { rowProgress, type ChecklistItem } from '@/lib/checklist';
import { formatDate } from '@/lib/format';
import type { Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { dueText } from './dueText';
import { move, remove } from './cardCommands';
import { ColumnIcon } from './ColumnIcon';
import { ownChange } from './ownChanges';

/** A moved Card appears anew in the other Column. Give the keyboard its place back, without scrolling. */
function focusCard(id: string): void {
  if (document.activeElement !== document.body) return;
  document
    .querySelector<HTMLElement>(`[data-card="${id}"] .board-card-menu button`)
    ?.focus({ preventScroll: true });
}

export function BoardCard({
  task,
  card,
  columns,
  current,
  phone,
  onStart,
  zieh,
  checklists,
  hasWaitingColumn,
  selected,
  onOpen,
}: {
  task: Task;
  card: Card;
  columns: BoardColumn[];
  current: string;
  phone: boolean;
  onStart: React.PointerEventHandler | undefined;
  /** MUSTER: Ziehen mit @dnd-kit. */
  zieh?: { ref: (e: Element | null) => void; handleRef: (e: Element | null) => void } | undefined;
  checklists: readonly ChecklistItem[];
  hasWaitingColumn: boolean;
  selected: boolean;
  onOpen: () => void;
}): React.JSX.Element {
  const row = useRef<HTMLLIElement>(null);
  const ziehRef = zieh?.ref;
  const attach = useCallback(
    (element: HTMLLIElement | null) => {
      row.current = element;
      ziehRef?.(element);
    },
    [ziehRef],
  );
  useLayoutEffect(() => {
    if (row.current && ownChange(task.id))
      return playMotion(row.current, 'entering', (clear) => clear());
  }, [task.id]);
  useLayoutEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);
  const day = useContext(BerlinDayContext);
  const { tasks, blockedBy } = useBlockerContext();
  const blocked = blockedLabel(task, tasks, blockedBy);
  const progress = rowProgress(task, checklists);
  const due = dueText(task, new Date(day));
  const open = task.status === 'open';
  const waiting = open && task.availability === 'waiting' && !hasWaitingColumn;
  const snoozed = open && task.availability === 'snoozed' && task.snooze_date !== '';

  return (
    <li
      ref={attach}
      data-card={card.id}
      className="board-card"
      data-selected={selected || undefined}
      data-done={!open || undefined}
    >
      <Link
        draggable={false}
        ref={zieh?.handleRef}
        onPointerDown={onStart}
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        search={{ fromProject: task.project }}
        className="board-card-link"
        aria-current={selected || undefined}
        onClick={(event) => {
          if (
            phone ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          onOpen();
        }}
      >
        <span className="board-card-title">{task.title}</span>
        {progress || due || waiting || snoozed ? (
          <span className="board-card-meta">
            {progress ? (
              <span>
                <ProgressBar progress={progress} numberShown />
                {t.checklist.progress(progress.done, progress.total)}
              </span>
            ) : null}
            {due ? (
              <time data-due={due.kind} dateTime={task.due_date}>
                {due.text}
              </time>
            ) : null}
            {waiting ? (
              <span>
                <Icon name="hourglass" />
                {t.move.waiting}
              </span>
            ) : null}
            {snoozed ? (
              <span>
                <Icon name="clock" />
                <time dateTime={task.snooze_date}>
                  {t.boards.snoozedUntil(formatDate(task.snooze_date))}
                </time>
              </span>
            ) : null}
          </span>
        ) : null}
        {blocked ? (
          <span className="board-card-meta board-card-blocked">
            <Icon name="ban" />
            <span className="board-card-blocker" title={blocked.title}>
              {t.blockers.reason(blocked.title)}
            </span>
            {blocked.more ? <span>{t.blockers.more(blocked.more)}</span> : null}
          </span>
        ) : null}
      </Link>
      <Menu
        floating
        sheet={phone}
        className="board-card-menu"
        triggerClassName="icon-button"
        triggerLabel={t.boards.cardActions(task.title)}
        trigger={<Icon name="more" />}
      >
        {(close) => (
          <>
            <div className="board-menu-label">{t.boards.moveTo}</div>
            {columns.map(({ column }) => (
              <MenuItem
                key={column.id}
                icon={<ColumnIcon sets={column.sets} />}
                label={column.name}
                checked={column.id === current}
                onSelect={() => {
                  close(true);
                  if (column.id === current) return;
                  // After the pending update of the board.
                  void move(card, column).then(() => setTimeout(() => focusCard(card.id)));
                }}
              />
            ))}
            <hr />
            <MenuItem
              label={t.boards.remove}
              onSelect={() => {
                close(true);
                void remove(card);
              }}
            />
          </>
        )}
      </Menu>
    </li>
  );
}
