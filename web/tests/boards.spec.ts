/// <reference lib="dom" />

import { randomBytes } from 'node:crypto';

import { expect, test, type Page, type TestInfo } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const projectName = 'Workshop';
const phone = (info: TestInfo) => info.project.name.includes('phone');
const id = () => randomBytes(8).toString('hex').slice(0, 15);
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

interface NamedRecord {
  id: string;
  name: string;
}

interface Task {
  id: string;
  title: string;
}

let pb: PocketBase;
let project: string;
let owner: string;
let projects: string[];

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  owner = record.id;
  ({ id: project } = await pb
    .collection('projects')
    .create({ owner, name: projectName, area: 'personal' }));
  projects = [project];
});

test.afterEach(async () => {
  const tasks = pb.collection('tasks');
  for (const project of projects ?? []) {
    for (const task of await tasks.getFullList({
      filter: pb.filter('project = {:project}', { project }),
    })) {
      await tasks.update(task.id, { project: '', deleted_at: new Date().toISOString() });
    }
    await pb.collection('projects').delete(project);
  }
  projects = [];
});

async function createBoard(
  name: string,
  projectId = project,
): Promise<{ board: NamedRecord; columns: [NamedRecord, NamedRecord, NamedRecord] }> {
  return pb.send('/api/taskroom/boards', {
    method: 'POST',
    body: { id: id(), name, project: projectId, columns: en.boards.defaultColumns },
  });
}

async function createColumn(board: string, name: string, sets: '' | 'waiting' = '') {
  return pb.collection('columns').create<NamedRecord>({ id: id(), owner, board, name, sets });
}

async function createTask(title: string, fields: Record<string, string> = {}) {
  return pb.collection('tasks').create<Task>({
    owner,
    project,
    title,
    status: 'open',
    availability: 'available',
    ...fields,
  });
}

async function place(task: Task, column: NamedRecord) {
  await pb.send('/api/taskroom/cards', {
    method: 'POST',
    body: { id: id(), task: task.id, column: column.id },
  });
}

async function openProjectLink(page: Page, name = projectName) {
  await page.getByRole('link', { name: /^Projects/ }).click();
  await page.getByRole('main').getByRole('link', { name, exact: false }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name, exact: true })).toBeVisible();
  return main;
}

async function openProject(page: Page) {
  await signIn(page, email, password);
  return openProjectLink(page);
}

async function openSettings(page: Page, mobile = false) {
  await page.getByRole('button', { name: en.appMenu.open }).click();
  const settings = mobile
    ? page
        .getByRole('dialog', { name: en.appMenu.title })
        .getByRole('button', { name: en.settings.title })
    : page.getByRole('menuitem', { name: en.settings.title });
  await settings.click();
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (!phone(info)) await page.mouse.move(5, 5);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-77-${name}.png` });
}

async function saveName(page: Page, name: string, label: string = en.boards.boardName) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(label).fill(name);
  await dialog.getByRole('button', { name: en.projects.save }).click();
  await expect(dialog).toHaveCount(0);
}

test('creates boards once, keeps each project tab and confirms deletion', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Board-Reiter gibt es in M6.3 nur am PC');
  // Register before the one-shot routes so WebKit keeps interception active throughout.
  let failProjects = false;
  await page.route('**/api/collections/projects/records?*', (route) =>
    failProjects ? route.fulfill({ status: 400, json: {} }) : route.continue(),
  );
  const main = await openProject(page);
  await expect(main.getByRole('tab')).toHaveCount(0);
  await expect(main.getByRole('textbox', { name: en.projects.addTask })).toBeVisible();
  await main.getByRole('button', { name: en.boards.newBoard }).click();

  const dialog = page.getByRole('dialog');
  const name = dialog.getByRole('textbox', { name: en.boards.boardName });
  await name.fill('Renovation');
  await page.route('**/api/taskroom/boards', (route) => route.abort(), { times: 1 });
  await name.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
  await name.fill('Temporary');
  await page.route(
    '**/api/taskroom/boards',
    async (route) => {
      expect((await route.fetch()).ok()).toBeTruthy();
      await route.abort();
    },
    { times: 1 },
  );
  await name.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
  failProjects = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(main.getByText(en.inbox.projectsLoadFailed)).toBeVisible();
  failProjects = false;
  await expect(name).toHaveValue('Temporary');
  await name.fill('Renovation');
  await name.press('Enter');
  const selected = main.getByRole('tab', { name: 'Renovation', selected: true });
  await expect(selected).toBeVisible();
  await expect(main.locator('.board-column h2')).toHaveText([...en.boards.defaultColumns]);
  expect(
    await pb
      .collection('boards')
      .getFullList({ filter: pb.filter('project = {:project}', { project }) }),
  ).toHaveLength(1);

  await selected.focus();
  await selected.press('ArrowLeft');
  await expect(main.getByRole('tab', { name: en.boards.list, selected: true })).toBeFocused();
  await expect(main.getByRole('textbox', { name: en.projects.addTask })).toBeVisible();
  await main.getByRole('tab', { name: en.boards.list }).press('End');

  const other = await pb.collection('projects').create({ owner, name: 'Garden', area: 'work' });
  projects.push(other.id);
  await createBoard('Planting', other.id);
  await openProjectLink(page, 'Garden');
  await expect(main.getByRole('tab', { name: en.boards.list, selected: true })).toBeVisible();
  await main.getByRole('tab', { name: 'Planting' }).click();
  await openProjectLink(page);
  await expect(selected).toBeVisible();
  await page.reload();
  await expect(selected).toBeVisible();

  await main.getByRole('button', { name: en.boards.boardActions('Renovation') }).click();
  await page.getByRole('menuitem', { name: en.boards.renameBoard }).click();
  await saveName(page, 'Refit');
  await expect(main.getByRole('tab', { name: 'Refit', selected: true })).toBeVisible();

  const task = await createTask('Keep this task');
  const { id: board } = await pb.collection('boards').getFirstListItem('name = "Refit"');
  const todo = await pb
    .collection('columns')
    .getFirstListItem<NamedRecord>(pb.filter('board = {:board} && name = "To do"', { board }));
  await place(task, todo);
  await expect(main.getByRole('link', { name: task.title })).toBeVisible();

  async function askForDeletion() {
    await main.getByRole('button', { name: en.boards.boardActions('Refit') }).click();
    await page.getByRole('menuitem', { name: en.boards.deleteBoard }).click();
    await expect(dialog.getByText(en.boards.deleteBoardPrompt)).toBeVisible();
  }
  await askForDeletion();
  await dialog.getByRole('button', { name: en.projects.cancel }).click();
  await expect(main.getByRole('tab', { name: 'Refit', selected: true })).toBeVisible();
  await askForDeletion();
  await dialog.getByRole('button', { name: en.task.delete, exact: true }).click();
  await expect(main.getByRole('tab')).toHaveCount(0);
  await expect(main.getByRole('link', { name: task.title })).toBeVisible();
});

test('sets up columns and keeps cards when a column is removed', async ({ page }, info) => {
  test.skip(phone(info), 'Spaltenmenüs gibt es in M6.3 nur am PC');
  const {
    board,
    columns: [todo, doing],
  } = await createBoard('Refit');
  const task = await createTask('Measure the wall');
  await place(task, todo);

  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  await main.getByRole('button', { name: en.boards.newColumn }).click();
  await saveName(page, 'Review', en.boards.columnName);
  const headings = main.locator('.board-column h2');
  await expect(headings).toHaveText(['To do', 'Doing', 'Review', 'Done']);

  async function menu(name: string) {
    await main.getByRole('button', { name: en.boards.columnActions(name) }).click();
    return page.getByRole('menu', { name: en.boards.columnActions(name) });
  }

  let entries = await menu('To do');
  const waiting = entries.getByRole('menuitemradio', { name: en.move.waiting });
  await expect(waiting).toBeDisabled();
  await expect(waiting).toHaveAccessibleDescription(en.boards.onlyEmpty);
  await expect(
    entries.getByRole('menuitemradio', { name: en.task.inProgress }),
  ).toHaveAccessibleDescription(en.boards.setBy('Doing'));
  await page.keyboard.press('Escape');
  await expect(main.getByRole('button', { name: en.boards.columnActions('To do') })).toBeFocused();

  let release!: () => void;
  const move = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    '**/api/taskroom/columns/*/move',
    async (route) => {
      await move;
      await route.continue();
    },
    { times: 1 },
  );
  entries = await menu('Review');
  await entries.getByRole('menuitem', { name: en.boards.moveLeft }).click();
  try {
    const remove = (await menu('To do')).getByRole('menuitem', { name: en.boards.deleteColumn });
    await expect(remove).toBeDisabled();
    await expect(remove).toHaveAccessibleDescription(en.boards.saving);
    await page.keyboard.press('Escape');
  } finally {
    release();
  }
  await expect(headings).toHaveText(['To do', 'Review', 'Doing', 'Done']);
  entries = await menu('Review');
  await entries.getByRole('menuitem', { name: en.boards.moveRight }).click();
  await expect(headings).toHaveText(['To do', 'Doing', 'Review', 'Done']);
  entries = await menu('Review');
  await entries.getByRole('menuitemradio', { name: en.move.waiting }).click();
  await expect(main.getByRole('region', { name: 'Review', exact: true })).toHaveAttribute(
    'data-sets',
    'waiting',
  );

  entries = await menu('Done');
  await expect(entries.getByRole('menuitem')).toHaveText([en.boards.rename]);
  await entries.getByRole('menuitem', { name: en.boards.rename }).click();
  await saveName(page, 'Finished', en.boards.columnName);
  await expect(headings).toHaveText(['To do', 'Doing', 'Review', 'Finished']);

  entries = await menu('To do');
  await entries.getByRole('menuitem', { name: en.boards.deleteColumn }).click();
  const doingColumn = main.getByRole('region', { name: doing.name, exact: true });
  await expect(doingColumn.getByRole('link', { name: task.title })).toBeVisible();
  entries = await menu('Doing');
  await expect(entries.getByRole('menuitem', { name: en.boards.deleteColumn })).toBeDisabled();
  await expect(
    entries.getByRole('menuitem', { name: en.boards.deleteColumn }),
  ).toHaveAccessibleDescription(en.boards.needsOneColumn);
});

test('renders cards and receives changes from another session while the board stays open', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Cards gibt es in M6.3 nur am PC');
  const {
    board,
    columns: [todo, doing],
  } = await createBoard('Refit');
  const review = await createColumn(board.id, 'Review');
  const blocked = await createTask('Install shelves', { due_date: 'tomorrow' });
  const blocker = await createTask('Measure the room');
  const secondBlocker = await createTask('Choose the shelves');
  const snoozed = await createTask('Order brackets', {
    availability: 'snoozed',
    snooze_date: 'tomorrow',
  });
  const waiting = await createTask('Confirm delivery', { availability: 'waiting' });
  const done = await createTask('Draw the floor plan');
  await pb.collection('blockers').create({ owner, task: blocked.id, blocker: blocker.id });
  await pb.collection('blockers').create({ owner, task: blocked.id, blocker: secondBlocker.id });
  await pb
    .collection('checklist_items')
    .create({ owner, task: blocker.id, title: 'Measure width', done: true });
  await pb
    .collection('checklist_items')
    .create({ owner, task: blocker.id, title: 'Measure depth' });
  await place(blocked, todo);
  await place(snoozed, todo);
  await place(blocker, doing);
  await place(waiting, review);
  await place(done, review);
  await pb.collection('tasks').update(done.id, { status: 'done' });
  // Done remains visible even after the Task has aged out of the Workset.
  await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400000));

  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const panel = main.getByRole('tabpanel', { name: board.name });
  const column = (name: string) => panel.getByRole('region', { name, exact: true });
  const todoCards = column('To do').getByRole('link');
  await expect(todoCards).toHaveText([
    /Install shelves.*Blocked by Measure the room.*\+1.*overdue/,
    /Order brackets.*Snoozed until \d{2}\.\d{2}\./,
  ]);
  await expect(column('Doing').getByRole('link')).toHaveText([/Measure the room.*1\/2/]);
  await expect(column('Review').getByRole('link')).toHaveText([/Confirm delivery.*Waiting/]);
  await expect(column('Done').getByRole('link')).toHaveText([done.title]);
  await expect(column('Done').locator('.board-card-title')).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );

  const date = new Date(Date.now() + 16 * 86400000).toISOString().slice(0, 10);
  await pb.collection('tasks').update(blocked.id, { due_date: date });
  await expect(todoCards.first()).toContainText(/due \d{2}\.\d{2}\./);
  await pb.collection('boards').update(board.id, { name: 'Renovation' });
  await expect(main.getByRole('tab', { name: 'Renovation', selected: true })).toBeVisible();
  const renamedPanel = main.getByRole('tabpanel', { name: 'Renovation' });
  const waitingColumn = await createColumn(board.id, 'Waiting', 'waiting');
  await expect(
    renamedPanel.getByRole('region', { name: 'Waiting', exact: true }).getByRole('link'),
  ).toHaveText([waiting.title]);
  await pb.collection('tasks').update(waiting.id, { availability: 'available' });
  await expect(
    renamedPanel
      .getByRole('region', { name: waitingColumn.name, exact: true })
      .getByText(en.boards.noTasks),
  ).toBeVisible();

  const scroll = main.locator('.board-columns');
  await expect
    .poll(() => scroll.evaluate((element) => element.scrollWidth > element.clientWidth))
    .toBe(true);
  await scroll.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  await expect(main.getByRole('button', { name: en.boards.newColumn })).toBeInViewport();
  await screenshot(page, info, 'columns-end');
  await scroll.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await screenshot(page, info, 'panels');

  await renamedPanel.getByRole('link', { name: /Install shelves/ }).click();
  await expect(main.getByRole('heading', { name: blocked.title })).toBeVisible();
  await main.getByRole('button', { name: en.details.title }).click();
  await expect(main.getByText('Renovation · To do')).toBeVisible();
  await main.getByRole('link', { name: projectName, exact: true }).click();
  await expect(main.getByRole('tab', { name: 'Renovation', selected: true })).toBeVisible();

  await openSettings(page);
  const setting = main.getByRole('group', { name: en.settings.columnStyle });
  await expect(
    setting.getByRole('button', { name: en.settings.columnStyles.panels }),
  ).toHaveAttribute('aria-pressed', 'true');
  await setting.getByRole('button', { name: en.settings.columnStyles.lines }).click();
  await expect(page.locator('html')).toHaveAttribute('data-column-style', 'lines');
  await screenshot(page, info, 'settings');
  await openProjectLink(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-column-style', 'lines');
  const boardColumns = main.locator('.board-column');
  await expect(boardColumns.nth(1)).toHaveCSS('border-inline-start-style', 'solid');
  await expect(boardColumns.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await screenshot(page, info, 'lines');
  const newColumn = main.getByRole('button', { name: en.boards.newColumn });
  const control = main.getByRole('button', { name: en.boards.newBoard });
  await expect(newColumn).toHaveCSS(
    'height',
    await control.evaluate((el) => getComputedStyle(el).height),
  );
  await newColumn.scrollIntoViewIfNeeded();
  await screenshot(page, info, 'lines-end');
});

test('keeps List usable if loading boards fails', async ({ page }, info) => {
  test.skip(phone(info), 'Nur am PC gibt es Board-Reiter mit eigener Fehlermeldung');
  const { board } = await createBoard('Refit');
  // Test manual recovery without a reconnect refreshing the boards before Try again.
  await page.route('**/api/realtime*', (route) => route.abort());
  const boards = '**/api/collections/boards/records?*';
  await page.route(boards, (route) => route.fulfill({ status: 400, json: {} }));
  const main = await openProject(page);
  const error = main.getByRole('alert').filter({ hasText: en.boards.loadFailed });
  await expect(error).toBeVisible();
  await expect(main.getByRole('tab')).toHaveCount(0);
  const add = main.getByRole('textbox', { name: en.projects.addTask });
  await add.fill('List still works');
  await add.press('Enter');
  await expect(main.getByRole('link', { name: /List still works/ })).toBeVisible();
  await page.unroute(boards);
  await error.getByRole('button', { name: en.inbox.retry }).click();
  await expect(main.getByRole('tab', { name: board.name })).toBeVisible();
  await expect(main.getByRole('tab', { name: en.boards.list, selected: true })).toBeVisible();
});

test('shows only List and hides Column style in the phone layout', async ({ page }, info) => {
  test.skip(!phone(info), 'Handy-Format');
  const {
    board,
    columns: [todo],
  } = await createBoard('Renovation');
  const task = await createTask('Measure the room');
  await place(task, todo);
  // A remembered desktop board must not affect a narrow viewport.
  await page.addInitScript(
    ({ project, boardId }) => {
      localStorage.setItem(`taskroom.projectTab.${project}`, boardId);
    },
    { project, boardId: board.id },
  );

  const main = await openProject(page);
  await expect(main.getByRole('tab')).toHaveCount(0);
  await expect(main.getByRole('button', { name: en.boards.newBoard })).toHaveCount(0);
  await expect(main.getByRole('link', { name: /Measure the room/ })).toBeVisible();
  await expect(main.getByRole('textbox', { name: en.projects.addTask })).toBeVisible();
  await screenshot(page, info, 'list');
  await main.getByRole('link', { name: en.task.back }).click();
  await main.getByRole('link', { name: en.task.back }).click();
  await openSettings(page, true);
  await expect(main.getByRole('group', { name: en.settings.animationStrength })).toBeVisible();
  await expect(main.getByRole('group', { name: en.settings.columnStyle })).toBeHidden();
  await screenshot(page, info, 'settings');
});

test('does not queue board or column deletions while offline', async ({ page, context }, info) => {
  test.skip(phone(info), 'Desktop only');
  const {
    board,
    columns: [todo],
  } = await createBoard('Refit');
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  await main.getByRole('button', { name: en.boards.boardActions(board.name) }).click();
  await page.getByRole('menuitem', { name: en.boards.deleteBoard }).click();
  const dialog = page.getByRole('dialog');
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await dialog.getByRole('button', { name: en.task.delete, exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
  await dialog.getByRole('button', { name: en.projects.cancel }).click();
  await main.getByRole('button', { name: en.boards.columnActions(todo.name) }).click();
  await page.getByRole('menuitem', { name: en.boards.deleteColumn }).click();
  await expect(page.getByRole('status')).toContainText(en.toast.notSaved);
  await context.setOffline(false);
  await page.reload();
  await expect(main.getByRole('tab', { name: board.name, selected: true })).toBeVisible();
  await expect(main.locator('.board-column h2')).toHaveText([...en.boards.defaultColumns]);
});

test('refreshes a stale first board response after subscribing', async ({ page }, info) => {
  test.skip(phone(info), 'Desktop only');
  const { board } = await createBoard('Before');
  await page.route(
    '**/api/collections/boards/records?*',
    async (route) => {
      const response = await route.fetch();
      await pb.collection('boards').update(board.id, { name: 'After' });
      // The initial read began before the new name and outlives subscription setup.
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const main = await openProject(page);
  await expect(main.getByRole('tab', { name: 'After' })).toBeVisible();
});

test('keeps the board position in open Details in sync with remote Task changes', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Desktop only');
  const {
    board,
    columns: [todo],
  } = await createBoard('Refit');
  await createColumn(board.id, 'Waiting', 'waiting');
  const task = await createTask('Choose shelves');
  await place(task, todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  await main.getByRole('link', { name: task.title }).click();
  await main.getByRole('button', { name: en.details.title }).click();
  await expect(main.getByText('Refit · To do')).toBeVisible();

  // Only the Task changes. The Card still remembers To do.
  await pb.collection('tasks').update(task.id, { availability: 'waiting' });
  await expect(main.getByText('Refit · Waiting')).toBeVisible();
  await pb.collection('tasks').update(task.id, { status: 'done' });
  await expect(main.getByText('Refit · Done')).toBeVisible();
  await pb.collection('tasks').update(task.id, { status: 'open', availability: 'available' });
  await expect(main.getByText('Refit · To do')).toBeVisible();
});

test('keeps the selected card visible and drafts with their task', async ({ page }, info) => {
  test.skip(phone(info), 'Side by side on desktop');
  const {
    board,
    columns: [todo, doing],
  } = await createBoard('Renovation');
  const review = await createColumn(board.id, 'Review');
  const first = await createTask('Choose shelves', { due_date: 'tomorrow' });
  const second = await createTask('Check measurements');
  await place(first, doing);
  await place(second, review);
  await place(await createTask('Order brackets'), todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const card = (task: Task) =>
    main.getByRole('tabpanel').getByRole('link', { name: new RegExp(task.title) });
  await card(second).click();
  await expect(card(second)).toBeInViewport({ ratio: 1 });
  const side = main.getByRole('complementary');
  await side.getByRole('button', { name: en.checklist.add, exact: true }).click();
  await side.getByRole('textbox', { name: en.checklist.addItem }).fill('Measure depth');
  await card(first).click();
  await expect(side.getByText(en.task.inProgress)).toBeVisible();
  await side.getByRole('button', { name: en.note.add }).click();
  await side.getByRole('textbox', { name: en.note.label }).fill('Leave room for the door.');
  await card(second).click();
  await expect(side.getByRole('textbox', { name: en.checklist.addItem })).toHaveValue(
    'Measure depth',
  );
  await expect(side.getByText(en.task.open, { exact: true })).toBeVisible();
  await card(first).click();
  await expect(side.locator('.task-note')).toContainText('Leave room for the door.');
  await side.getByRole('button', { name: en.details.title }).click();
  await expect(side.getByText('Renovation · Doing')).toBeVisible();
  await side.getByRole('button', { name: en.checklist.add, exact: true }).click();
  const add = side.getByRole('textbox', { name: en.checklist.addItem });
  await add.fill('Compare prices');
  await add.press('Enter');
  await expect(side.getByRole('checkbox', { name: 'Compare prices' })).not.toBeChecked();
  await expect(side.locator('.status-pill .progress-ring')).toBeVisible();
  await page.mouse.move(5, 5);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-79-board.png` });
  await side.getByRole('button', { name: en.move.title }).click();
  await page.keyboard.press('Escape');
  await expect(side).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(side).toHaveCount(0);
  await expect(card(first)).toBeFocused();
  await card(second).click();
  await side.getByRole('button', { name: en.boards.closeTask }).click();
  await expect(side).toHaveCount(0);

  await page.setViewportSize({ width: 900, height: 640 });
  await card(first).press('Enter');
  await expect(side).toBeVisible();
  await expect(card(first)).toBeInViewport({ ratio: 1 });
  await expect(main.getByRole('tab', { selected: true })).toBeInViewport({ ratio: 1 });
});

test('keeps the open task and card in sync after a remote check', async ({ page }, info) => {
  test.skip(phone(info), 'Side by side on desktop');
  const { board, columns } = await createBoard('Renovation');
  const task = await createTask('Check dimensions');
  await place(task, columns[0]);
  const item = await pb
    .collection('checklist_items')
    .create({ owner, task: task.id, title: 'Height' });
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const card = main.getByRole('link', { name: /Check dimensions/ });
  await card.click();
  const side = main.getByRole('complementary');
  const checkbox = side.getByRole('checkbox', { name: 'Height' });
  await expect(checkbox).not.toBeChecked();
  await expect(side.locator('.status-pill')).toHaveText(en.task.open);
  await pb.collection('checklist_items').update(item.id, { done: true });
  await expect(card).toContainText('1/1');
  await expect(checkbox).toBeChecked();
  await expect(side.locator('.status-pill')).toHaveText(en.task.inProgress);
});

test('shows every board and checks again before leaving boards', async ({ page }, info) => {
  const other = await pb.collection('projects').create({ owner, name: 'Garden', area: 'work' });
  projects.push(other.id);
  const first = await createBoard('Renovation');
  const second = await createBoard('Shopping');
  const task = await createTask('Choose shelves');
  await place(task, first.columns[1]);
  await place(task, second.columns[0]);
  const main = await openProject(page);
  const row = main.getByRole('link', { name: new RegExp(task.title) });
  await expect(row).toContainText(en.task.inProgress);
  if (!phone(info)) {
    const inbox = page.getByRole('navigation').getByRole('link', { name: /Choose shelves/ });
    await expect(inbox).toContainText(en.task.inProgress);
  }
  await row.click();
  await expect(main.locator('.status-pill:visible')).toHaveText(en.task.inProgress);
  await expect(main.locator('.status-pill:visible .progress-ring')).toHaveCount(0);
  if (phone(info)) await main.getByRole('button', { name: en.inspector.title }).click();
  const context = phone(info) ? page.getByRole('dialog') : main.getByRole('complementary');
  await context.getByRole('button', { name: en.details.title }).click();
  await expect(context.locator('.task-details-boards dd')).toHaveText([
    'Renovation · Doing',
    'Shopping · To do',
  ]);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-79-details.png` });
  if (phone(info)) await page.keyboard.press('Escape');
  await main.getByRole('button', { name: en.move.title, exact: true }).click();
  await page.getByRole('button', { name: 'Garden', exact: true }).click();
  const warning = page.locator('.move-confirm');
  await expect(warning).toContainText(en.move.leaves(['Renovation', 'Shopping']));
  await pb.collection('boards').update(second.board.id, { name: 'Supplies' });
  const confirm = warning.getByRole('button', { name: en.move.title });
  await confirm.click();
  await expect(warning).toContainText(en.move.leaves(['Renovation', 'Supplies']));
  await confirm.click();
  await expect(warning).toHaveCount(0);
  await expect(main.locator('.task-breadcrumb')).toContainText('Garden');
  await expect(main.locator('.status-pill:visible')).toHaveText(en.task.open);
});
