import { useContext, useLayoutEffect, useRef } from 'react';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { ProgressBar } from '@/components/ProgressBar';
import { playMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import { blockedLabel } from '@/lib/blockers';
import { rowProgress, type ChecklistItem } from '@/lib/checklist';
import { formatShortDate } from '@/lib/format';
import type { Task } from '@/lib/tasks';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { dueText } from './dueText';
import { move, remove } from './cardCommands';
import type { CardGroup, ToolCard } from './cardSlots';
import { ColumnIcon } from './ColumnIcon';
import { OpenTaskLink } from './OpenTaskLink';
import { ownChange } from './ownChanges';

/** A moved Card appears anew in the other slot. Give the keyboard its place back, without scrolling. */
function focusCard(id: string): void {
  if (document.activeElement !== document.body) return;
  document
    .querySelector<HTMLElement>(`[data-card="${id}"] .board-card-menu button`)
    ?.focus({ preventScroll: true });
}

export function BoardCard({
  task,
  card,
  groups,
  current,
  phone,
  onStart,
  checklists,
  hasWaitingColumn,
  removeLabel,
  selected,
  onOpen,
}: {
  task: Task;
  card: ToolCard;
  groups: readonly CardGroup[];
  /** The slot it lies in. */
  current: string;
  phone: boolean;
  onStart: React.PointerEventHandler | undefined;
  checklists: readonly ChecklistItem[];
  hasWaitingColumn: boolean;
  removeLabel: string;
  selected: boolean;
  onOpen: () => void;
}): React.JSX.Element {
  const row = useRef<HTMLLIElement>(null);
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
      ref={row}
      data-card={card.id}
      className="board-card"
      data-selected={selected || undefined}
      data-done={!open || undefined}
    >
      <OpenTaskLink
        task={task}
        phone={phone}
        selected={selected}
        onOpen={onOpen}
        onPointerDown={onStart}
        className="board-card-link"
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
                  {t.boards.snoozedUntil(formatShortDate(task.snooze_date, day))}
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
      </OpenTaskLink>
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
            {groups.map(({ slot }) => (
              <MenuItem
                key={slot.id}
                icon={<ColumnIcon sets={slot.sets} />}
                label={slot.name}
                checked={slot.id === current}
                onSelect={() => {
                  close(true);
                  if (slot.id === current) return;
                  // After the pending update of the board.
                  void move(card, slot).then(() => setTimeout(() => focusCard(card.id)));
                }}
              />
            ))}
            <hr />
            <MenuItem
              label={removeLabel}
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
