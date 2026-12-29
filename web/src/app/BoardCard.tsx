import { Link } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef } from 'react';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { playMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import { blockedLabel } from '@/lib/blockers';
import type { BoardColumn, Card } from '@/lib/boards';
import { rowProgress, type ChecklistItem } from '@/lib/checklist';
import { dueLabel } from '@/lib/dueDate';
import { formatDayMonth, formatProgress } from '@/lib/format';
import type { Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { move, remove } from './cardCommands';
import { ColumnIcon } from './ColumnIcon';
import { ownChange } from './ownChanges';

/** The Card moved through its menu: it appears anew in the other Column and takes the focus back. */
let focusAfterMove: string | undefined;

export function BoardCard({
  task,
  card,
  columns,
  current,
  phone,
  onStart,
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
  checklists: readonly ChecklistItem[];
  hasWaitingColumn: boolean;
  selected: boolean;
  onOpen: () => void;
}): React.JSX.Element {
  const row = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    if (row.current && ownChange(task.id))
      return playMotion(row.current, 'entering', (clear) => clear());
  }, [task.id]);
  useLayoutEffect(() => {
    if (focusAfterMove !== card.id) return;
    focusAfterMove = undefined;
    // The board must not scroll sideways to the Card, just as when the menu closes.
    row.current
      ?.querySelector<HTMLButtonElement>('.board-card-menu button')
      ?.focus({ preventScroll: true });
  }, [card.id]);
  useLayoutEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);
  const day = useContext(BerlinDayContext);
  const { tasks, blockedBy } = useBlockerContext();
  const blocked = blockedLabel(task, tasks, blockedBy);
  const progress = rowProgress(task, checklists);
  const due = dueLabel(task, new Date(day));
  const open = task.status === 'open';
  const waiting = open && task.availability === 'waiting' && !hasWaitingColumn;
  const snoozed = open && task.availability === 'snoozed' && task.snooze_date !== '';

  return (
    <li
      ref={row}
      data-card={card.id}
      className="board-card"
      data-selected={selected || undefined}
      data-blocked={!!blocked || undefined}
      data-done={!open || undefined}
    >
      <Link
        draggable={false}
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
        {blocked ? (
          <span className="board-card-meta board-card-blocked">
            <Icon name="ban" />
            <span className="board-card-blocker" title={blocked.title}>
              {t.blockers.reason(blocked.title)}
            </span>
            {blocked.more ? <span>{t.blockers.more(blocked.more)}</span> : null}
          </span>
        ) : null}
        {progress || due || waiting || snoozed ? (
          <span className="board-card-meta">
            {progress ? (
              <span>
                <Icon name="list" />
                {formatProgress(progress)}
              </span>
            ) : null}
            {due ? (
              <time data-due={due.kind} dateTime={task.due_date}>
                {due.kind === 'upcoming' ? t.dueDate.upcoming(due.date) : t.dueDate[due.kind]}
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
                  {t.boards.snoozedUntil(formatDayMonth(task.snooze_date))}
                </time>
              </span>
            ) : null}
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
                  focusAfterMove = card.id;
                  void move(card, column).finally(() => {
                    if (focusAfterMove === card.id) focusAfterMove = undefined;
                  });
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
