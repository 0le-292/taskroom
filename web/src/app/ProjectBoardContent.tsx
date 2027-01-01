import { useQuery } from '@tanstack/react-query';
import {
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { boardDataQuery } from '@/lib/boardRecords';
import type { Board } from '@/lib/boards';
import { projectToolsOf, type ProjectTool } from '@/lib/projectTools';
import { matrixDataQuery } from '@/lib/matrixRecords';
import { MatrixView } from './MatrixView';
import type { Project } from '@/lib/tasks';

import { BoardDialog, type BoardEdit } from './BoardDialog';
import { BoardView } from './BoardView';
import { useBoardUpdates } from './useBoardUpdates';
import { usePhoneLayout } from '@/components/phoneLayout';

function lastTabKey(project: string): string {
  return `taskroom.projectTab.${project}`;
}

function lastTab(project: string): string | null {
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
  heading,
  list,
}: {
  project: Project;
  heading: ReactNode;
  list: ReactNode;
}): React.JSX.Element {
  const phone = usePhoneLayout();
  const records = useQuery(boardDataQuery);
  const data = records.isSuccess ? records.data : undefined;
  const matrixRecords = useQuery(matrixDataQuery);
  const matrices = matrixRecords.isSuccess ? matrixRecords.data : undefined;
  const tools = projectToolsOf({ boards: data, matrices, timelines: undefined }, project.id);
  const [chosen, setChosen] = useState(() => lastTab(project.id));
  const [edit, setEdit] = useState<BoardEdit>();
  const active = tools.find((item) => tabKey(item) === chosen);
  const board = active?.kind === 'board' ? active.tool : undefined;
  const matrix = active?.kind === 'matrix' ? active.tool : undefined;
  const prefix = useId();
  const tabId = (id: string | null) => `${prefix}-tab-${id ?? 'list'}`;
  const panelId = `${prefix}-panel`;
  const selected = active ? tabKey(active) : null;
  useBoardUpdates(active ? 'board' : 'projects');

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
      <div className="project-view-heading">
        {heading}
        <div className="board-tab-bar">
          {tools.length ? (
            <ToolTabs
              tools={tools}
              selected={selected}
              tabId={tabId}
              panelId={panelId}
              onChoose={choose}
              onEdit={setEdit}
            />
          ) : null}
          <Menu
            floating
            sheet={phone}
            triggerLabel={t.boards.addTool}
            triggerClassName="icon-button"
            trigger={<Icon name="plus" />}
          >
            {(close) => (
              <>
                <MenuItem
                  icon={<Icon name="board" />}
                  label={t.details.board}
                  description={t.boards.boardHint}
                  onSelect={() => {
                    close(true);
                    setEdit({ type: 'newBoard', project: project.id });
                  }}
                />
                <MenuItem
                  icon={<Icon name="matrix" />}
                  label={t.boards.matrix}
                  description={t.boards.matrixHint}
                  onSelect={() => {
                    close(true);
                    setEdit({ type: 'newMatrix', project: project.id });
                  }}
                />
              </>
            )}
          </Menu>
        </div>
        {matrixRecords.isError ? (
          <LoadError
            className="board-feedback"
            message={t.boards.matrixLoadFailed}
            retry={() => void matrixRecords.refetch()}
          />
        ) : null}
        {records.isError ? (
          <LoadError
            className="board-feedback"
            message={t.boards.loadFailed}
            retry={() => void records.refetch()}
          />
        ) : null}
      </div>
      {matrix && matrices ? (
        <MatrixView
          key={matrix.id}
          matrix={matrix}
          data={matrices}
          phone={phone}
          project={project}
          panelId={panelId}
          tabId={tabId(selected)}
        />
      ) : board && data ? (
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
          id={tools.length ? panelId : undefined}
          role={tools.length ? 'tabpanel' : undefined}
          aria-labelledby={tools.length ? tabId(null) : undefined}
        >
          {list}
        </div>
      )}
      {edit ? (
        <BoardDialog
          edit={edit}
          onClose={() => setEdit(undefined)}
          onSaved={(created) => {
            if (created && edit.type === 'newMatrix') choose('matrix:' + created);
            if (created && edit.type === 'newBoard') choose(created);
            // After the pending update of the board.
            if (created && edit.type === 'newColumn') setTimeout(() => showColumn(created));
            if (edit.type === 'deleteBoard' || edit.type === 'deleteMatrix') {
              const next = tools.find((other) => other.tool.id !== edit.board.id);
              choose(next ? tabKey(next) : null);
            }
            setEdit(undefined);
          }}
        />
      ) : null}
    </>
  );
}

// Existing board tabs are stored as the bare record ID.
function tabKey({ tool, kind }: ProjectTool) {
  return kind === 'board' ? tool.id : kind + ':' + tool.id;
}

function ToolTabs({
  tools,
  onEdit,
  selected,
  tabId,
  panelId,
  onChoose,
}: {
  tools: ProjectTool[];
  onEdit: (edit: BoardEdit) => void;
  selected: string | null;
  tabId: (id: string | null) => string;
  panelId: string;
  onChoose: (id: string | null) => void;
}): React.JSX.Element {
  const phone = usePhoneLayout();
  const activeTab = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selected, tools.length]);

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
      {[null, ...tools].map((item) => {
        const id = item ? tabKey(item) : null;
        const name = item?.tool.name ?? t.boards.list;
        return (
          <Fragment key={id ?? 'list'}>
            <button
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
              <Icon name={item?.kind === 'matrix' ? 'matrix' : item ? 'board' : 'list'} />
              <span>{name}</span>
            </button>
            {item && selected === id ? (
              item.kind === 'board' ? (
                <OpenBoardMenu board={item.tool} onEdit={onEdit} />
              ) : (
                <Menu
                  floating
                  sheet={phone}
                  triggerClassName="icon-button"
                  triggerLabel={t.boards.matrixActions(name)}
                  trigger={<Icon name="more" />}
                >
                  {(close) => (
                    <>
                      <MenuItem
                        label={t.boards.renameMatrix}
                        icon={<Icon name="pencil" />}
                        onSelect={() => {
                          close(true);
                          onEdit({ type: 'renameMatrix', board: item.tool });
                        }}
                      />
                      <MenuItem
                        danger
                        label={t.boards.deleteMatrix}
                        icon={<Icon name="trash" />}
                        onSelect={() => {
                          close(true);
                          onEdit({ type: 'deleteMatrix', board: item.tool });
                        }}
                      />
                    </>
                  )}
                </Menu>
              )
            ) : null}
          </Fragment>
        );
      })}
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
