import { useQuery } from '@tanstack/react-query';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { Icon } from '@/components/Icon';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { boardDataQuery } from '@/lib/boardRecords';
import { boardsOf, type Board } from '@/lib/boards';
import type { Project } from '@/lib/tasks';

import { BoardDialog, type BoardEdit } from './BoardDialog';
import { BoardView } from './BoardView';
import { useBoardUpdates } from './useBoardUpdates';
import { usePhoneLayout } from './useTaskActions';

function lastTabKey(project: string): string {
  return `taskroom.projectTab.${project}`;
}

function lastBoard(project: string): string | null {
  try {
    return localStorage.getItem(lastTabKey(project));
  } catch {
    return null;
  }
}

/** A new Column may start beyond the edge: at the PC the Column itself, on the phone its name. */
function showColumn(id: string): void {
  document
    .querySelector(`[data-column="${id}"], [data-column-name="${id}"]`)
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function ProjectBoardContent({
  project,
  list,
}: {
  project: Project;
  list: ReactNode;
}): React.JSX.Element {
  const phone = usePhoneLayout();
  const records = useQuery(boardDataQuery);
  const data = records.isSuccess ? records.data : undefined;
  const boards = boardsOf(data, project.id);
  const [chosen, setChosen] = useState(() => lastBoard(project.id));
  const [edit, setEdit] = useState<BoardEdit>();
  const board = boards.find(({ id }) => id === chosen);
  const prefix = useId();
  const tabId = (id: string | null) => `${prefix}-tab-${id ?? 'list'}`;
  const panelId = `${prefix}-panel`;
  const selected = board?.id ?? null;
  useBoardUpdates(board ? 'board' : false);

  function choose(id: string | null): void {
    setChosen(id);
    try {
      if (id === null) localStorage.removeItem(lastTabKey(project.id));
      else localStorage.setItem(lastTabKey(project.id), id);
    } catch {
      // The choice still works while this Project view is open.
    }
  }

  return (
    <>
      <div className="project-view-heading" data-has-tabs={boards.length > 0 || undefined}>
        <h1 className="project-title">
          <ProjectSymbol symbol={project.symbol} />
          {project.name}
        </h1>
        {data ? (
          <div className="board-tab-bar">
            {boards.length > 0 ? (
              <BoardTabs
                boards={boards}
                selected={selected}
                tabId={tabId}
                panelId={panelId}
                onChoose={choose}
              />
            ) : null}
            {board ? <OpenBoardMenu key={board.id} board={board} onEdit={setEdit} /> : null}
            <button
              type="button"
              className="button button-quiet board-tab board-new"
              onClick={() => setEdit({ type: 'newBoard', project: project.id })}
            >
              <Icon name="plus" />
              {t.boards.newBoard}
            </button>
          </div>
        ) : null}
        {records.isError ? (
          <LoadError
            className="board-feedback"
            message={t.boards.loadFailed}
            retry={() => void records.refetch()}
          />
        ) : null}
      </div>
      {board && data ? (
        <BoardView
          key={board.id}
          board={board}
          phone={phone}
          project={project}
          data={data}
          panelId={panelId}
          tabId={tabId(board.id)}
          onEdit={setEdit}
        />
      ) : (
        <div
          className="tool-view-body project-list-content"
          id={boards.length ? panelId : undefined}
          role={boards.length ? 'tabpanel' : undefined}
          aria-labelledby={boards.length ? tabId(null) : undefined}
        >
          {list}
        </div>
      )}
      {edit ? (
        <BoardDialog
          edit={edit}
          phone={phone}
          onClose={() => setEdit(undefined)}
          onSaved={(created) => {
            if (created && edit.type === 'newBoard') choose(created);
            // After the pending update of the board.
            if (created && edit.type === 'newColumn') setTimeout(() => showColumn(created));
            if (edit.type === 'deleteBoard') {
              choose(boards.find((other) => other.id !== edit.board.id)?.id ?? null);
            }
            setEdit(undefined);
          }}
        />
      ) : null}
    </>
  );
}

function BoardTabs({
  boards,
  selected,
  tabId,
  panelId,
  onChoose,
}: {
  boards: readonly Board[];
  selected: string | null;
  tabId: (id: string | null) => string;
  panelId: string;
  onChoose: (id: string | null) => void;
}): React.JSX.Element {
  const activeTab = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  function navigate(event: KeyboardEvent<HTMLDivElement>): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const current = tabs.indexOf(event.target as HTMLButtonElement);
    if (current === -1) return;
    event.preventDefault();
    let next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    tabs[next]?.focus();
    tabs[next]?.click();
  }

  return (
    <div className="board-tabs" role="tablist" aria-label={t.boards.views} onKeyDown={navigate}>
      {[{ id: null, name: t.boards.list }, ...boards].map(({ id, name }) => (
        <button
          key={id ?? 'list'}
          type="button"
          className="button board-tab"
          role="tab"
          id={tabId(id)}
          ref={selected === id ? activeTab : undefined}
          aria-selected={selected === id}
          aria-controls={selected === id ? panelId : undefined}
          tabIndex={selected === id ? 0 : -1}
          title={name}
          onClick={() => onChoose(id)}
        >
          <span>{name}</span>
        </button>
      ))}
    </div>
  );
}

function OpenBoardMenu({
  board,
  onEdit,
}: {
  board: Board;
  onEdit: (edit: BoardEdit) => void;
}): React.JSX.Element {
  const phone = usePhoneLayout();
  return (
    <Menu
      floating
      sheet={phone}
      triggerClassName="icon-button"
      triggerLabel={t.boards.boardActions(board.name)}
      trigger={<Icon name="more" />}
    >
      {(close) => (
        <>
          <MenuItem
            icon={<Icon name="plus" />}
            label={t.boards.newColumn}
            onSelect={() => {
              close(true);
              onEdit({ type: 'newColumn', board });
            }}
          />
          <hr />
          <MenuItem
            icon={<Icon name="pencil" />}
            label={t.boards.renameBoard}
            onSelect={() => {
              close(true);
              onEdit({ type: 'renameBoard', board });
            }}
          />
          <MenuItem
            icon={<Icon name="trash" />}
            label={t.boards.deleteBoard}
            danger
            onSelect={() => {
              close(true);
              onEdit({ type: 'deleteBoard', board });
            }}
          />
        </>
      )}
    </Menu>
  );
}
