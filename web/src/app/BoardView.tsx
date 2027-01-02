import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { boardDataQuery, deleteBoardRecord, moveColumn, updateColumn } from '@/lib/boardRecords';
import {
  boardColumnsOf,
  columnsCollection,
  columnAfterDelete,
  takesCards,
  type Column,
  type Board,
  type BoardColumn,
  type BoardData,
} from '@/lib/boards';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { allDoneQuery } from '@/lib/tasks';
import { withAllDone } from '@/lib/workset';

import { BoardAddTask } from './BoardAddTask';
import { CardRows } from './CardRows';
import type { BoardEdit } from './BoardDialog';
import { useBlockerContext } from './blockerContext';
import { ColumnIcon } from './ColumnIcon';
import { showToast } from './toast';
import { ToolPanel, type ToolViewProps } from './ToolPanel';
import { useCardDrag } from './useCardDrag';
import { useColumnSwipe } from './useColumnSwipe';
import { useTaskBeside } from './useTaskBeside';

const columnOptions = [
  { sets: '', label: t.boards.unchanged },
  { sets: 'in_progress', label: t.task.inProgress },
  { sets: 'waiting', label: t.move.waiting },
] as const;

type ColumnChange = () => Promise<{ columns: Column[] } | Column | void>;
type ColumnSetting = (typeof columnOptions)[number]['sets'];

function settingReason(
  current: BoardColumn,
  columns: readonly BoardColumn[],
  sets: ColumnSetting,
  onlyHome: boolean,
): string | undefined {
  if (sets === current.column.sets) return;
  const other = sets && columns.find(({ column }) => column.sets === sets);
  if (other) return t.boards.setBy(other.column.name);
  if (sets === 'waiting' && onlyHome) return t.boards.needsAnotherColumn;
  if ((sets === 'waiting' || current.column.sets === 'waiting') && current.cards.length > 0) {
    return t.boards.onlyEmpty;
  }
}

export function BoardView({
  board,
  data,
  onEdit,
  ...frame
}: ToolViewProps & {
  board: Board;
  data: BoardData;
  onEdit: (edit: BoardEdit) => void;
}): React.JSX.Element {
  const { phone } = frame;
  const { tasks } = useBlockerContext();
  const done = useQuery(allDoneQuery);
  const checklists = useQuery(openChecklistsQuery);
  const columns = boardColumnsOf(data, withAllDone(tasks, done.data), board.id);
  const groups = columns.map(({ column, cards }) => ({ slot: column, cards }));
  const columnKey = `taskroom.boardColumn.${board.id}`;
  const [chosenColumn, setChosenColumn] = useState(() => {
    try {
      return sessionStorage.getItem(columnKey);
    } catch {
      return null;
    }
  });
  const activeIndex = Math.max(
    0,
    columns.findIndex(({ column }) => column.id === chosenColumn),
  );
  const activeGroup = columns[activeIndex];
  const activeColumn = activeGroup?.column.id;
  // Keep the first visible column by ID even before the first tap or swipe.
  if (phone && activeColumn && activeColumn !== chosenColumn) setChosenColumn(activeColumn);
  useEffect(() => {
    if (!phone || !activeColumn) return;
    try {
      sessionStorage.setItem(columnKey, activeColumn);
    } catch {
      // The current selection still works while the Board is open.
    }
  }, [phone, columnKey, activeColumn]);

  const activeButton = useRef<HTMLButtonElement>(null);
  const columnRegion = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!phone) return;
    activeButton.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [phone, activeColumn, activeIndex, activeGroup?.column.name]);
  useLayoutEffect(() => {
    if (phone && columnRegion.current) columnRegion.current.scrollTop = 0;
  }, [phone, activeColumn]);

  function chooseColumn(index: number) {
    const column = columns[index]?.column;
    if (column) setChosenColumn(column.id);
  }

  const swipe = useColumnSwipe((direction) => chooseColumn(activeIndex + direction));
  const { selected, setSelected, ...beside } = useTaskBeside(
    columns.flatMap(({ cards }) => cards.map(({ task }) => task)),
  );
  const { start, drop } = useCardDrag(groups);
  const hasWaitingColumn = columns.some(({ column }) => column.sets === 'waiting');
  const homeCount = columns.filter(({ column }) => takesCards(column)).length;
  const client = useQueryClient();
  const change = useMutation({
    networkMode: 'always',
    mutationFn: (run: ColumnChange) => run(),
    onError: () => showToast({ kind: 'notSaved' }),
    onSettled: async (result) => {
      const { queryKey } = boardDataQuery;
      if (result && 'columns' in result) {
        // A move returns the whole order. Use it before accepting the next move.
        client.setQueryData(
          queryKey,
          (current) =>
            current && {
              ...current,
              columns: [
                ...current.columns.filter((item) => item.board !== board.id),
                ...result.columns,
              ],
            },
        );
        void client.invalidateQueries({ queryKey });
      } else {
        await client.invalidateQueries({ queryKey });
      }
    },
  });
  const columnMenu = (group: BoardColumn, index: number) => (
    <ColumnMenu
      key={group.column.id}
      group={group}
      columns={columns}
      moveLeftBefore={columns[index - 1]?.column.id}
      moveRightBefore={columns[index + 2]?.column.id}
      onlyHome={homeCount === 1 && takesCards(group.column)}
      saving={change.isPending}
      change={change.mutate}
      phone={phone}
      onRename={() => onEdit({ type: 'renameColumn', column: group.column })}
    />
  );

  return (
    <ToolPanel {...frame} {...beside} done={done} checklists={checklists}>
      {phone && activeGroup ? (
        <div className="board-column-strip">
          <div className="board-column-names" role="group" aria-label={t.boards.columns}>
            {columns.map(({ column, cards }, index) => (
              <button
                key={column.id}
                data-column-name={column.id}
                ref={activeColumn === column.id ? activeButton : undefined}
                type="button"
                className="button button-quiet board-column-name"
                aria-current={activeColumn === column.id || undefined}
                title={column.name}
                onClick={() => chooseColumn(index)}
              >
                <span className="board-column-label">{column.name}</span>
                <span className="count">{cards.length.toLocaleString('de-DE')}</span>
              </button>
            ))}
          </div>
          {columnMenu(activeGroup, activeIndex)}
        </div>
      ) : null}
      <div
        className="board-columns"
        ref={columnRegion}
        tabIndex={0}
        role="region"
        aria-labelledby={frame.tabId}
        {...(phone ? swipe : {})}
      >
        {columns.map((group, index) => {
          if (phone && index !== activeIndex) return null;
          const { column, cards } = group;
          const preview = !phone && drop?.slot === column.id;
          return (
            <BoardColumnView
              preview={preview}
              add={
                column.sets !== 'done' ? (
                  <BoardAddTask board={board} column={column} data={data} phone={phone} />
                ) : null
              }
              key={column.id}
              group={group}
              menu={phone ? null : columnMenu(group, index)}
            >
              <CardRows
                cards={cards}
                slot={column}
                groups={groups}
                drop={drop}
                phone={phone}
                start={start}
                selected={selected}
                setSelected={setSelected}
                checklists={checklists.data ?? []}
                hasWaitingColumn={hasWaitingColumn}
                removeLabel={t.boards.remove}
              />
            </BoardColumnView>
          );
        })}
      </div>
    </ToolPanel>
  );
}

function BoardColumnView({
  group: { column, cards },
  menu,
  add,
  preview,
  children,
}: {
  group: BoardColumn;
  menu: React.ReactNode;
  add: React.ReactNode;
  preview: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  const heading = useId();
  return (
    <section
      data-slot={column.id}
      className="colored-block board-column"
      data-sets={column.sets}
      aria-labelledby={heading}
    >
      <header className="board-column-header">
        {column.sets ? <ColumnIcon sets={column.sets} /> : null}
        <h2 id={heading} title={column.name}>
          {column.name}
        </h2>
        <span className="count">{cards.length.toLocaleString('de-DE')}</span>
        {menu}
      </header>
      {cards.length > 0 || preview ? (
        <ul className="board-cards">{children}</ul>
      ) : (
        <p className="board-column-empty">{t.boards.noTasks}</p>
      )}
      {add}
    </section>
  );
}

function ColumnMenu({
  group,
  columns,
  moveLeftBefore,
  moveRightBefore,
  onlyHome,
  saving,
  phone,
  change,
  onRename,
}: {
  group: BoardColumn;
  columns: readonly BoardColumn[];
  moveLeftBefore: string | undefined;
  moveRightBefore: string | undefined;
  onlyHome: boolean;
  saving: boolean;
  phone: boolean;
  change: (run: ColumnChange) => void;
  onRename: () => void;
}): React.JSX.Element {
  const { column } = group;
  const pending = saving ? t.boards.saving : undefined;

  return (
    <Menu
      floating
      sheet={phone}
      align="end"
      triggerClassName="icon-button"
      triggerLabel={t.boards.columnActions(column.name)}
      trigger={<Icon name="more" />}
    >
      {(close) => {
        function run(command: ColumnChange): void {
          close(true);
          change(command);
        }

        return (
          <>
            <MenuItem
              icon={<Icon name="pencil" />}
              label={t.boards.rename}
              onSelect={() => {
                close(true);
                onRename();
              }}
            />
            {column.sets !== 'done' ? (
              <>
                {moveLeftBefore !== undefined ? (
                  <MenuItem
                    icon={<Icon name="chevronLeft" />}
                    label={t.boards.moveLeft}
                    unavailable={pending}
                    onSelect={() => run(() => moveColumn(column.id, moveLeftBefore))}
                  />
                ) : null}
                {moveRightBefore !== undefined ? (
                  <MenuItem
                    icon={<Icon name="chevronRight" />}
                    label={t.boards.moveRight}
                    unavailable={pending}
                    onSelect={() => run(() => moveColumn(column.id, moveRightBefore))}
                  />
                ) : null}
                <hr />
                <div role="group" aria-label={t.boards.sets}>
                  <div className="board-menu-label" aria-hidden="true">
                    {t.boards.sets}
                  </div>
                  {columnOptions.map(({ sets, label }) => (
                    <MenuItem
                      key={sets}
                      label={label}
                      checked={column.sets === sets}
                      unavailable={pending ?? settingReason(group, columns, sets, onlyHome)}
                      onSelect={() => {
                        if (column.sets === sets) close(true);
                        else run(() => updateColumn(column.id, { sets }));
                      }}
                    />
                  ))}
                </div>
                <hr />
                <MenuItem
                  icon={<Icon name="trash" />}
                  label={t.boards.deleteColumn}
                  unavailable={onlyHome ? t.boards.needsOneColumn : pending}
                  danger
                  onSelect={() =>
                    run(async () => {
                      const next = columnAfterDelete(
                        columns.map((item) => item.column),
                        column.id,
                      );
                      await deleteBoardRecord(columnsCollection, column.id);
                      if (group.cards.length > 0 && takesCards(column) && next) {
                        showToast({ kind: 'columnDeleted', column: next.name });
                      }
                    })
                  }
                />
              </>
            ) : null}
          </>
        );
      }}
    </Menu>
  );
}
