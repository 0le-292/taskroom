import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { t } from '@/i18n/en';
import { blockedByQuery } from '@/lib/blockedBy';
import { boardDataQuery } from '@/lib/boardRecords';
import { matrixDataQuery } from '@/lib/matrixRecords';
import { allDoneQuery, worksetQuery, type Project, type Task } from '@/lib/tasks';
import { timelineDataQuery } from '@/lib/timelineRecords';

import { BlockerContext } from './blockerContext';
import { queryClient } from './queryClient';

/** Timeline im Project (#145): Was offen ist, bleibt offen, auch wenn der Server ausfällt oder die Task erledigt wird. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal('ResizeObserver', function (report: (entries: unknown[]) => void) {
  return {
    observe: () => report([{ contentRect: { width: 1000 } }]),
    unobserve: () => undefined,
    disconnect: () => undefined,
  };
});
vi.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
}));
Element.prototype.scrollIntoView = () => undefined;

vi.mock(import('./useBoardUpdates'), () => ({ useBoardUpdates: () => undefined }));
vi.mock(import('./OpenTaskLink'), () => ({
  OpenTaskLink: ({ task, onOpen }) => <button onClick={onOpen}>{task.title}</button>,
}));
vi.mock(import('./TaskView'), () => ({
  BoardTask: ({ task }) => <aside>{`${task.title} ${task.status}`}</aside>,
}));

const { ProjectBoardContent } = await import('./ProjectBoardContent');

const project = { id: 'p1', name: 'Werkstatt' } as Project;
const task = {
  ...{
    id: 't1',
    project: 'p1',
    title: 'Boden streichen',
    status: 'open',
    availability: 'available',
  },
  ...{ due_date: '', snooze_date: '', deleted_at: '', created: '2027-01-01' },
} as Task;
const timeline = { id: 'tl', owner: 'u1', project: 'p1', name: 'Plan', created: '', updated: '' };

function Project(): React.JSX.Element {
  const context = { workset: useQuery(worksetQuery), pairs: useQuery(blockedByQuery) };
  return (
    <BlockerContext.Provider value={context}>
      <ProjectBoardContent project={project} heading={null} list={<p>List of tasks</p>} />
    </BlockerContext.Provider>
  );
}

let root: Root;
let host: HTMLElement;
const perform = (action: () => void) =>
  act(async () => {
    action();
    for (let turn = 0; turn < 8; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  });
const click = (label: string) =>
  perform(() =>
    [...document.querySelectorAll('button')]
      .find((button) => (button.ariaLabel ?? button.textContent) === label)!
      .click(),
  );

beforeEach(async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
  localStorage.setItem('taskroom.projectTab.p1', 'timeline:tl');
  queryClient.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } });
  queryClient.setQueryData(boardDataQuery.queryKey, { boards: [], columns: [], cards: [] });
  queryClient.setQueryData(matrixDataQuery.queryKey, { matrices: [], cards: [] });
  queryClient.setQueryData(timelineDataQuery.queryKey, { timelines: [timeline], periods: [] });
  queryClient.setQueryData(worksetQuery.queryKey, [task]);
  queryClient.setQueryData(allDoneQuery.queryKey, []);
  queryClient.setQueryData(blockedByQuery.queryKey, []);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await perform(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Project />
      </QueryClientProvider>,
    ),
  );
});

afterEach(async () => {
  await perform(() => root.unmount());
  host.remove();
  queryClient.clear();
  localStorage.clear();
});

it('bleibt samt angefangener neuer Task stehen, wenn ein späteres Laden scheitert', async () => {
  await click(t.timeline.views.weeks);
  await click(t.timeline.newTask);
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog).not.toBeNull();
  await perform(() => void queryClient.refetchQueries({ queryKey: timelineDataQuery.queryKey }));
  expect(queryClient.getQueryState(timelineDataQuery.queryKey)?.status).toBe('error');
  expect(document.querySelector('[role="dialog"]')).toBe(dialog);
  expect(host.textContent).toContain(t.boards.tools.timeline.loadFailed);
  expect(host.textContent).not.toContain('List of tasks');
});

it('eine Task ohne Tage bleibt daneben offen, wenn man sie dort erledigt', async () => {
  await click(task.title);
  expect(host.querySelector('aside')?.textContent).toBe('Boden streichen open');
  await perform(() => {
    queryClient.setQueryData(worksetQuery.queryKey, [{ ...task, status: 'done' as const }]);
  });
  expect(host.querySelector('aside')?.textContent).toBe('Boden streichen done');
});
