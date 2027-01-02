import { useQuery } from '@tanstack/react-query';
import {
  Fragment,
  useEffect,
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
import { newToolKindsOf, projectToolsOf, type ProjectTool } from '@/lib/projectTools';
import { matrixDataQuery } from '@/lib/matrixRecords';
import type { Project } from '@/lib/tasks';
import { timelineOf } from '@/lib/timeline';
import { timelineDataQuery } from '@/lib/timelineRecords';

import { BoardDialog, type BoardEdit } from './BoardDialog';
import { BoardView } from './BoardView';
import { dropDraftsIn } from './creationDraft';
import { MatrixView } from './MatrixView';
import { TimelineView } from './TimelineView';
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
  // What is loaded stays on screen if a later read fails, along with any window opened from it. The message says so.
  const records = useQuery(boardDataQuery);
  const data = records.data;
  const matrixRecords = useQuery(matrixDataQuery);
  const matrices = matrixRecords.data;
  const timelineRecords = useQuery(timelineDataQuery);
  const timelines = timelineRecords.data;
  const toolData = { boards: data, matrices, timelines };
  const tools = projectToolsOf(toolData, project.id);
  const [chosen, setChosen] = useState(() => lastTab(project.id));
  const [edit, setEdit] = useState<BoardEdit>();
  const hasTimeline = timelineOf(timelines, project.id) !== undefined;
  useEffect(() => {
    // After a lost answer the timeline may be there after all. Its window does not open a second time.
    if (hasTimeline && !edit) dropDraftsIn('newTool', 'timeline', project.id);
  }, [hasTimeline, edit, project.id]);
  const active = tools.find((item) => tabKey(item) === chosen);
  const board = active?.kind === 'board' ? active.tool : undefined;
  const matrix = active?.kind === 'matrix' ? active.tool : undefined;
  const timeline = active?.kind === 'timeline' ? active.tool : undefined;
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
            {(close) =>
              newToolKindsOf(
                // Another device may have created the only timeline in the meantime.
                { ...toolData, timelines: timelineRecords.isSuccess ? timelines : undefined },
                project.id,
              ).map((kind) => (
                <MenuItem
                  key={kind}
                  icon={<Icon name={kind} />}
                  label={kind === 'board' ? t.details.board : t.boards.tools[kind].name}
                  description={kind === 'board' ? t.boards.boardHint : t.boards.tools[kind].hint}
                  onSelect={() => {
                    close(true);
                    setEdit(
                      kind === 'board'
                        ? { type: 'newBoard', project: project.id }
                        : { type: 'newTool', kind, project: project.id },
                    );
                  }}
                />
              ))
            }
          </Menu>
        </div>
        {timelineRecords.isError ? (
          <LoadError
            className="board-feedback"
            message={t.boards.tools.timeline.loadFailed}
            retry={() => void timelineRecords.refetch()}
          />
        ) : null}
        {matrixRecords.isError ? (
          <LoadError
            className="board-feedback"
            message={t.boards.tools.matrix.loadFailed}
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
      {timeline && timelines ? (
        <TimelineView
          key={timeline.id}
          timeline={timeline}
          data={timelines}
          phone={phone}
          project={project}
          panelId={panelId}
          tabId={tabId(selected)}
        />
      ) : matrix && matrices ? (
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
            if (created && edit.type === 'newTool') choose(edit.kind + ':' + created);
            if (created && edit.type === 'newBoard') choose(created);
            // After the pending update of the board.
            if (created && edit.type === 'newColumn') setTimeout(() => showColumn(created));
            if (edit.type === 'deleteBoard' || edit.type === 'deleteTool') {
              const deleted = 'tool' in edit ? edit.tool : edit.board;
              const next = tools.find((other) => other.tool.id !== deleted.id);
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
              <Icon name={item?.kind ?? 'list'} />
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
                  triggerLabel={t.boards.tools[item.kind].actions(name)}
                  trigger={<Icon name="more" />}
                >
                  {(close) => (
                    <>
                      <MenuItem
                        label={t.boards.tools[item.kind].rename}
                        icon={<Icon name="pencil" />}
                        onSelect={() => {
                          close(true);
                          onEdit({ type: 'renameTool', ...item });
                        }}
                      />
                      <MenuItem
                        danger
                        label={t.boards.tools[item.kind].delete}
                        icon={<Icon name="trash" />}
                        onSelect={() => {
                          close(true);
                          onEdit({ type: 'deleteTool', ...item });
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
