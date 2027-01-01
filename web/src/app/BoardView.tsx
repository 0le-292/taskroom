import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from 'react';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { boardDataQuery, deleteBoardRecord, moveColumn, updateColumn } from '@/lib/boardRecords';
import {
  boardColumnsOf,
  columnAfterDelete,
  takesCards,
  type Column,
  type Board,
  type BoardColumn,
  type BoardData,
} from '@/lib/boards';
import { useBoardZiehen, ZiehFlaeche, ZiehKarte, ZielSpalte } from '@/muster/boardZiehen';
import { useNeu } from '@/muster/schalter';
import { openChecklistsQuery } from '@/lib/checklistItems';
import { allDoneQuery, type Project } from '@/lib/tasks';

import { BoardAddTask } from './BoardAddTask';
import { BoardCard } from './BoardCard';
import type { BoardEdit } from './BoardDialog';
import { useBlockerContext } from './blockerContext';
import { ColumnIcon } from './ColumnIcon';
import { BoardTask } from './TaskView';
import { showToast } from './toast';
import { useCardDrag } from './useCardDrag';
import { useColumnSwipe } from './useColumnSwipe';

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
  phone,
  project,
  data,
  panelId,
  tabId,
  onEdit,
}: {
  board: Board;
  phone: boolean;
  project: Project;
  data: BoardData;
  panelId: string;
  tabId: string;
  onEdit: (edit: BoardEdit) => void;
}): React.JSX.Element {
  const { tasks, workset, pairs } = useBlockerContext();
  const done = useQuery(allDoneQuery);
  const checklists = useQuery(openChecklistsQuery);
  // Newer workset entries win during a refresh, including those now open or in Trash.
  const byId = new Map((done.data ?? []).map((task) => [task.id, task]));
  for (const task of tasks) byId.set(task.id, task);
  const columns = boardColumnsOf(data, [...byId.values()], board.id);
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

  const neu = useNeu('ziehen');
  const ziehen = useBoardZiehen({ columns, phone, activeIndex, chooseColumn });
  const shown = neu ? ziehen.gezeigt : columns;
  const swipe = useColumnSwipe((direction) => {
    if (!ziehen.warZiehen()) chooseColumn(activeIndex + direction);
  });
  const [selected, setSelected] = useState<string>();
  const current =
    selected && columns.some(({ cards }) => cards.some(({ task }) => task.id === selected))
      ? byId.get(selected)
      : undefined;
  const panel = useRef<HTMLDivElement>(null);
  function close() {
    panel.current?.querySelector<HTMLAnchorElement>('.board-card-link[aria-current]')?.focus();
    setSelected(undefined);
  }
  if (selected && !current) setSelected(undefined);
  useEffect(() => {
    if (!selected) return;
    function dismiss(event: KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        !document.querySelector('[role="dialog"], [data-menu-panel], [data-held]')
      )
        close();
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [selected]);
  const { start, drop } = useCardDrag(columns);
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
  const errors = [
    { query: workset, message: t.inbox.loadFailed },
    { query: done, message: t.projects.doneLoadFailed },
    { query: pairs, message: t.blockers.loadFailed },
    { query: checklists, message: t.checklist.loadFailed },
  ];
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
    <ZiehFlaeche aktiv={neu} provider={ziehen.provider}>
      <div
        ref={panel}
        onPointerDownCapture={ziehen.beginneBeruehrung}
        className="project-board"
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId}
      >
        {errors.map(({ query, message }) =>
          query.isError ? (
            <LoadError
              key={message}
              className="board-feedback"
              message={message}
              retry={() => void query.refetch()}
            />
          ) : null,
        )}
        {phone && activeGroup ? (
          <div className="board-column-strip">
            <div className="board-column-names" role="group" aria-label={t.boards.columns}>
              {shown.map(({ column, cards }, index) => (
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
          className={neu ? 'board-columns ziehbar' : 'board-columns'}
          ref={columnRegion}
          tabIndex={0}
          role="region"
          aria-labelledby={tabId}
          {...(phone ? swipe : {})}
        >
          {shown.map((group, index) => {
            if (phone && index !== activeIndex) return null;
            const { column, cards } = group;
            const gap =
              !phone && drop?.column === column.id ? (
                <li className="board-drop" aria-hidden="true" style={{ height: drop.height }} />
              ) : null;
            const view = (dropRef?: (element: Element | null) => void) => (
              <BoardColumnView
                dropRef={dropRef}
                preview={!!gap}
                add={
                  column.sets !== 'done' ? (
                    <BoardAddTask board={board} column={column} data={data} phone={phone} />
                  ) : null
                }
                key={column.id}
                group={group}
                menu={phone ? null : columnMenu(group, index)}
              >
                {cards.map(({ card, task }, cardIndex) => {
                  const boardCard = (zieh?: ComponentProps<typeof BoardCard>['zieh']) => (
                    <BoardCard
                      card={card}
                      current={column.id}
                      columns={columns}
                      phone={phone}
                      onStart={phone || neu ? undefined : (event) => start(event, card, column.id)}
                      zieh={zieh}
                      selected={task.id === selected}
                      onOpen={() => setSelected(task.id)}
                      task={task}
                      checklists={checklists.data ?? []}
                      hasWaitingColumn={hasWaitingColumn}
                    />
                  );
                  return neu ? (
                    <ZiehKarte
                      key={card.id}
                      card={card}
                      name={task.title}
                      column={column.id}
                      index={cardIndex}
                    >
                      {boardCard}
                    </ZiehKarte>
                  ) : (
                    <Fragment key={card.id}>
                      {drop?.before === card.id ? gap : null}
                      {boardCard()}
                    </Fragment>
                  );
                })}
                {!drop?.before ? gap : null}
              </BoardColumnView>
            );
            return neu ? (
              <ZielSpalte key={column.id} column={column}>
                {view}
              </ZielSpalte>
            ) : (
              view()
            );
          })}
        </div>
      </div>
      {!phone && current ? (
        <BoardTask key={current.id} task={current} project={project} onClose={close} />
      ) : null}
    </ZiehFlaeche>
  );
}

function BoardColumnView({
  group: { column, cards },
  menu,
  add,
  preview,
  dropRef,
  children,
}: {
  group: BoardColumn;
  menu: React.ReactNode;
  add: React.ReactNode;
  preview: boolean;
  dropRef?: ((element: Element | null) => void) | undefined;
  children: React.ReactNode;
}): React.JSX.Element {
  const heading = useId();
  return (
    <section
      ref={dropRef}
      data-column={column.id}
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
                      await deleteBoardRecord('column', column.id);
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
