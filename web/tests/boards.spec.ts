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
  await main.getByRole('button', { name: en.boards.addTool }).click();
  await page
    .getByRole(phone(info) ? 'button' : 'menuitem', { name: en.details.board, exact: true })
    .click();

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
  await main.getByRole('button', { name: en.boards.boardActions(board.name) }).click();
  await page.getByRole('menuitem', { name: en.boards.newColumn }).click();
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
  await expect(page.getByText(en.toast.columnDeleted(doing.name))).toBeVisible();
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
    /Install shelves.*Overdue \d{2}\.\d{2}\..*Blocked by Measure the room.*\+1/,
    /Order brackets.*Snoozed until \d{2}\.\d{2}\./,
  ]);
  await expect(column('Doing').getByRole('link')).toHaveText([/Measure the room.*1 of 2/]);
  await expect(column('Review').getByRole('link')).toHaveText([/Confirm delivery.*Waiting/]);
  await expect(column('Done').getByRole('link')).toHaveText([done.title]);
  await expect(column('Done').locator('.board-card-title')).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );

  const date = new Date(Date.now() + 16 * 86400000).toISOString().slice(0, 10);
  await pb.collection('tasks').update(blocked.id, { due_date: date });
  await expect(todoCards.first()).toContainText(/[A-Z][a-z]{2} \d{2}\.\d{2}\./);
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
  await expect(main.getByRole('button', { name: en.boards.newColumn })).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Done', exact: true })).toBeInViewport();
  await screenshot(page, info, 'columns-end');
  await scroll.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await screenshot(page, info, 'panels');

  await renamedPanel.getByRole('link', { name: /Install shelves/ }).click();
  await expect(main.getByRole('heading', { name: blocked.title })).toBeVisible();
  await main.getByRole('button', { name: en.details.title }).click();
  await expect(main.getByText('Renovation · To do')).toBeVisible();
  await main
    .locator('.task-breadcrumb')
    .getByRole('link', { name: projectName, exact: true })
    .click();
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
  await boardColumns.last().scrollIntoViewIfNeeded();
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
  // The first open Project task enables board loading in TaskList. Keep the
  // failure in place until that request has also returned.
  await expect(error).toBeVisible();
  await page.unroute(boards);
  await error.getByRole('button', { name: en.inbox.retry }).click();
  await expect(main.getByRole('tab', { name: board.name })).toBeVisible();
  await expect(main.getByRole('tab', { name: en.boards.list, selected: true })).toBeVisible();
});

test('opens the remembered board, offers List and hides Column style on the phone', async ({
  page,
}, info) => {
  test.skip(!phone(info), 'Handy-Format');
  const {
    board,
    columns: [todo],
  } = await createBoard('Renovation');
  const task = await createTask('Measure the room');
  await place(task, todo);
  // The chosen Project view applies in both layouts.
  await page.addInitScript(
    ({ project, boardId }) => {
      localStorage.setItem(`taskroom.projectTab.${project}`, boardId);
    },
    { project, boardId: board.id },
  );

  const main = await openProject(page);
  await expect(main.getByRole('tab', { name: board.name, selected: true })).toBeVisible();
  await expect(main.getByRole('button', { name: en.boards.addTool })).toBeVisible();
  await expect(main.getByRole('link', { name: /Measure the room/ })).toBeVisible();
  await main.getByRole('tab', { name: en.boards.list }).click();
  await expect(main.getByRole('textbox', { name: en.projects.addTask })).toBeVisible();
  await screenshot(page, info, 'list');
  await main.getByRole('link', { name: en.task.back }).click();
  await main.getByRole('link', { name: en.task.back }).click();
  await openSettings(page, true);
  await expect(main.getByRole('group', { name: en.settings.animationStrength })).toBeVisible();
  await expect(main.getByRole('group', { name: en.settings.columnStyle })).toBeHidden();
  await screenshot(page, info, 'settings');
});

test('sets up a board and its columns through the controls for each layout', async ({
  page,
}, info) => {
  const mobile = phone(info);
  const main = await openProject(page);
  const entry = (name: string) =>
    mobile
      ? page.getByRole('dialog').getByRole('button', { name, exact: true })
      : page.getByRole('menuitem', { name, exact: true });

  await main.getByRole('button', { name: en.boards.addTool }).click();
  await page
    .getByRole(phone(info) ? 'button' : 'menuitem', { name: en.details.board, exact: true })
    .click();
  await saveName(page, 'Renovation');
  await main.getByRole('button', { name: en.boards.boardActions('Renovation') }).click();
  await entry(en.boards.renameBoard).click();
  await saveName(page, 'Refit');
  await expect(main.getByRole('tab', { name: 'Refit', selected: true })).toBeVisible();

  await main.getByRole('button', { name: en.boards.boardActions('Refit') }).click();
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-82-board-menu.png` });
  await entry(en.boards.newColumn).click();
  await saveName(page, 'Review', en.boards.columnName);
  if (mobile) await main.getByRole('button', { name: 'Review 0' }).click();
  await main.getByRole('button', { name: en.boards.columnActions('Review') }).click();
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-80-column-actions.png` });
  await entry(en.boards.rename).click();
  await saveName(page, 'Approval', en.boards.columnName);

  await main.getByRole('button', { name: en.boards.columnActions('Approval') }).click();
  await (
    mobile
      ? entry(en.move.waiting)
      : page.getByRole('menuitemradio', { name: en.move.waiting, exact: true })
  ).click();
  await expect(main.locator('.board-column[data-sets="waiting"]')).toBeVisible();
  await main.getByRole('button', { name: en.boards.columnActions('Approval') }).click();
  await entry(en.boards.moveLeft).click();
  const approval = mobile
    ? main.getByRole('button', { name: 'Approval 0' })
    : main.getByRole('heading', { name: 'Approval' });
  const ordered = mobile
    ? main
        .getByRole('group', { name: en.boards.columns })
        .getByRole('button')
        .filter({ hasText: /\S/ })
    : main.locator('.board-column h2');
  await expect(ordered).toHaveText(
    mobile ? ['To do0', 'Approval0', 'Doing0', 'Done0'] : ['To do', 'Approval', 'Doing', 'Done'],
  );
  await expect(approval).toBeVisible();
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-80-setup.png` });

  await main.getByRole('button', { name: en.boards.columnActions('Approval') }).click();
  await entry(en.boards.deleteColumn).click();
  await expect(approval).toHaveCount(0);
  await main.getByRole('button', { name: en.boards.boardActions('Refit') }).click();
  await entry(en.boards.deleteBoard).click();
  await page.getByRole('dialog').getByRole('button', { name: en.task.delete, exact: true }).click();
  await expect(main.getByRole('tab')).toHaveCount(0);
});

test('keeps the initial phone column selected after moving it and wraps long names', async ({
  page,
}, info) => {
  test.skip(!phone(info), 'Handy-Format');
  const {
    board,
    columns: [todo],
  } = await createBoard('Renovation');
  const name = 'W'.repeat(60);
  await pb.collection('columns').update(todo.id, { name });
  const task = await createTask('Measure');
  await place(task, todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  await main.getByRole('button', { name: en.boards.columnActions(name) }).tap();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: en.boards.moveRight }).tap();
  const names = main.getByRole('group', { name: en.boards.columns });
  await expect(names.getByRole('button').first()).toHaveText('Doing0');
  await expect(names.getByRole('button', { name: name + ' 1' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await main.getByRole('button', { name: en.boards.cardActions(task.title) }).tap();
  await expect(sheet.getByRole('button', { name, pressed: true })).toBeVisible();
  expect(await sheet.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
});

test('swipes long columns, opens the normal task screen and moves and removes cards by sheet', async ({
  page,
}, info) => {
  test.skip(!phone(info), 'Handy-Format');
  const {
    board,
    columns: [todo, doing],
  } = await createBoard('Renovation');
  const review = await createColumn(board.id, 'Review');
  const task = await createTask('Choose shelves');
  await place(task, doing);
  for (let index = 1; index <= 16; index++) {
    await place(await createTask(`Measure shelf ${index}`), todo);
  }
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const column = (name: string) =>
    main.getByRole('group', { name: en.boards.columns }).getByRole('button', { name, exact: true });
  await expect(column('To do 16')).toHaveAttribute('aria-current', 'true');
  await expect(column('Doing 1')).toBeVisible();
  await expect(main.locator('.board-column')).toHaveCount(1);
  const region = main.locator('.board-columns');
  await region.locator('.board-card-link').last().scrollIntoViewIfNeeded();
  await expect.poll(() => region.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await expect(column('To do 16')).toHaveAttribute('aria-current', 'true');

  async function swipe(dx: number, dy: number) {
    const target = region.locator('.board-card-link').last();
    const pointer = { pointerId: 7, pointerType: 'touch', isPrimary: true };
    await target.dispatchEvent('pointerdown', { ...pointer, clientX: 240, clientY: 400 });
    await target.dispatchEvent('pointerup', { ...pointer, clientX: 240 + dx, clientY: 400 + dy });
  }

  await swipe(-120, 10);
  await expect(column('Doing 1')).toHaveAttribute('aria-current', 'true');
  const card = main.getByRole('link', { name: task.title });
  await expect(card).toBeVisible();
  await swipe(-65, 110);
  await expect(column('Doing 1')).toHaveAttribute('aria-current', 'true');
  await card.tap();
  await expect(main.getByRole('heading', { name: en.task.rename(task.title) })).toBeVisible();
  await expect(main.getByRole('button', { name: en.inspector.title, exact: true })).toBeVisible();
  await main.getByRole('link', { name: en.task.back }).click();
  await expect(column('Doing 1')).toHaveAttribute('aria-current', 'true');
  await expect(card).toBeVisible();

  const actions = main.getByRole('button', { name: en.boards.cardActions(task.title) });
  const dimensions = await actions.boundingBox();
  expect(dimensions?.width).toBeGreaterThanOrEqual(44);
  expect(dimensions?.height).toBeGreaterThanOrEqual(44);
  await actions.tap();
  const sheet = page.getByRole('dialog', { name: en.boards.cardActions(task.title) });
  await expect(sheet.getByText(en.boards.moveTo)).toBeVisible();
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-80-card-actions.png` });
  await sheet.getByRole('button', { name: review.name }).tap();
  await expect(column('Doing 0')).toHaveAttribute('aria-current', 'true');
  await column('Review 1').tap();
  await expect(card).toBeVisible();
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-80-board.png` });
  await actions.tap();
  await sheet.getByRole('button', { name: en.boards.remove }).tap();
  await expect(column('Review 0')).toHaveAttribute('aria-current', 'true');
  await expect(card).toHaveCount(0);
  await main.getByRole('button', { name: en.projects.addTask }).tap();
  const add = page.getByRole('dialog', { name: en.projects.addTask });
  await add.getByRole('textbox', { name: en.boards.newOrExisting }).fill(task.title);
  await add.getByRole('button', { name: task.title, exact: true }).tap();
  await expect(add).toHaveCount(0);
  await expect(column('Review 1')).toHaveAttribute('aria-current', 'true');
  await expect(card).toBeVisible();
  await main.getByRole('button', { name: en.projects.addTask }).tap();
  await add.getByRole('textbox', { name: en.boards.newOrExisting }).fill('Order brackets');
  await add.getByRole('button', { name: /Order brackets/ }).tap();
  await expect(column('Review 2')).toHaveAttribute('aria-current', 'true');
  await add.getByRole('button', { name: en.move.close }).tap();
  await expect(main.getByRole('link', { name: 'Order brackets' })).toBeVisible();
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
  let delivered = false;
  await page.route(
    '**/api/collections/boards/records?*',
    async (route) => {
      const response = await route.fetch();
      await pb.collection('boards').update(board.id, { name: 'After' });
      // The initial read began before the new name and outlives subscription setup.
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.fulfill({ response });
      delivered = true;
    },
    { times: 1 },
  );
  const main = await openProject(page);
  await expect.poll(() => delivered).toBe(true);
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
  await expect(side.locator('.task-checklist .progress-bar')).toBeVisible();
  await page.mouse.move(5, 5);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-79-board.png` });
  await side.getByRole('button', { name: en.move.title }).click();
  await page.keyboard.press('Escape');
  await expect(side).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(side).toHaveCount(0);
  await expect(card(first)).toBeFocused();
  for (const selector of ['.task-breadcrumb', '.task-details']) {
    await card(first).click();
    if (selector === '.task-details')
      await side.getByRole('button', { name: en.details.title }).click();
    await side.locator(selector).getByRole('link', { name: projectName }).click();
    await expect(side).toHaveCount(0);
    await expect(card(first)).toBeFocused();
  }
  await card(second).click();
  await side.getByRole('button', { name: en.boards.closeTask }).click();
  await expect(side).toHaveCount(0);

  await page.setViewportSize({ width: 900, height: 640 });
  await card(first).press('Enter');
  await expect(side).toBeVisible();
  await expect(card(first)).toBeInViewport({ ratio: 1 });
  await expect(main.getByRole('tab', { selected: true })).toBeInViewport({ ratio: 1 });
});

test('Escape cancels a card drag before closing the open task', async ({ page }, info) => {
  test.skip(phone(info), 'Mouse only');
  const { board, columns } = await createBoard('Renovation');
  const task = await createTask('Check dimensions');
  await place(task, columns[0]);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const card = main.getByRole('link', { name: task.title });
  await card.click();
  const side = main.getByRole('complementary');
  await side.getByRole('button', { name: en.details.title }).click();
  const menu = main.getByRole('button', { name: en.boards.cardActions(task.title) });
  await expect(menu).toHaveCSS('opacity', '1');
  await card.hover();
  await page.mouse.down();
  await main.getByRole('heading', { name: columns[1].name }).hover();
  await expect(main.locator('.board-drop')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(main.locator('.board-drop')).toHaveCount(0);
  await expect(side.getByText('Renovation · To do')).toBeVisible();
  await menu.click();
  await page.getByRole('menuitemradio', { name: columns[1].name }).click();
  await expect(side.getByText('Renovation · Doing')).toBeVisible();
  await expect(side.locator('.status-pill')).toHaveText(en.task.inProgress);
  await page.keyboard.press('Escape');
  await expect(card).toBeFocused();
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
  await expect(card).toContainText('1 of 1');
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
    await expect(inbox.getByRole('img', { name: en.task.inProgress })).toBeVisible();
  }
  await row.click();
  await expect(main.locator('.status-pill:visible')).toHaveText(en.task.inProgress);
  await expect(main.locator('.status-pill:visible .progress-bar')).toHaveCount(0);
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

test('keeps one task and card after a lost reply and adds unassigned tasks', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Phone board follows in #80');
  await createBoard('Renovation');
  await createTask('Measure the room');
  const loose = await createTask('Buy timber', { project: '' });
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  const todo = main.getByRole('region', { name: 'To do', exact: true });
  await todo.getByRole('button', { name: en.projects.addTask }).click();
  const input = todo.getByPlaceholder(en.boards.newOrExisting);
  await expect(todo.getByText('Buy timber')).toBeVisible();
  await input.fill('e');
  await expect(todo.getByText(en.boards.newTask, { exact: true })).toBeVisible();
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-78-add.png` });
  await input.fill('Order paint');
  await page.route(
    '**/api/taskroom/cards',
    async (route) => {
      expect((await route.fetch()).ok()).toBeTruthy();
      await route.abort();
    },
    { times: 1 },
  );
  await input.press('Enter');
  await expect(todo.getByRole('alert')).toBeVisible();
  await expect(input).toHaveValue('Order paint');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(todo.getByRole('link', { name: 'Order paint' })).toHaveCount(1);
  expect(
    await pb.collection('tasks').getFullList({
      filter: pb.filter('project = {:project} && title = "Order paint"', { project }),
    }),
  ).toHaveLength(1);
  await todo.getByText('Buy timber').click();
  await expect(todo.getByRole('link', { name: 'Buy timber' })).toBeVisible();
  expect((await pb.collection('tasks').getOne(loose.id)).project).toBe(project);
});

test('moves by keyboard and undoes waiting, completion and removal', async ({ page }, info) => {
  test.skip(phone(info), 'Phone board follows in #80');
  const {
    board,
    columns: [todo],
  } = await createBoard('Renovation');
  await createColumn(board.id, 'Approval', 'waiting');
  await place(await createTask('Order paint'), todo);
  await place(await createTask('Measure'), todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  const actions = main.getByRole('button', { name: en.boards.cardActions('Order paint') });
  const links = main.getByRole('region', { name: 'To do', exact: true }).getByRole('link');
  for (const name of ['Approval', 'Done', en.boards.remove]) {
    await actions.press('Enter');
    const item = page.getByRole(name === en.boards.remove ? 'menuitem' : 'menuitemradio', {
      name,
      exact: true,
    });
    await expect(item).toBeVisible();
    if (name === 'Approval') {
      await atRest(page);
      await page.screenshot({ path: `${shots}/${info.project.name}-78-menu.png` });
    }
    await item.press('Enter');
    await expect(links).toHaveText(['Measure']);
    if (name !== en.boards.remove) {
      await expect(main.getByRole('region', { name, exact: true }).getByRole('link')).toHaveText(
        'Order paint',
      );
      await expect(actions).toBeFocused();
      expect(await main.locator('.board-columns').evaluate((board) => board.scrollLeft)).toBe(0);
    }
    await page.getByRole('button', { name: en.toast.undo, exact: true }).click();
    await expect(links).toHaveText(['Order paint', 'Measure']);
  }
});

test('reconciles live cards during drag, cancels and rolls back failed moves', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Mouse only');
  const {
    columns: [todo, doing],
  } = await createBoard('Renovation');
  await place(await createTask('Order paint'), todo);
  await place(await createTask('Measure'), todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  const source = main.getByRole('link', { name: 'Order paint' });
  const target = main.getByRole('heading', { name: 'Doing' });
  const links = main.getByRole('region', { name: 'Doing', exact: true }).getByRole('link');
  // A small horizontal drag must not reorder cards or follow the link on Escape.
  const box = await source.boundingBox();
  if (!box) throw new Error('Missing source card');
  const y = box.y + box.height * 0.75;
  await page.mouse.move(box.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, y);
  await expect(main.locator('.board-drop + li')).toContainText('Measure');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await atRest(page);
  await expect(main.getByRole('tab', { name: 'Renovation' })).toBeVisible();

  await source.hover();
  await page.mouse.down();
  await target.hover();
  await expect(page.locator('.board-drop')).toBeVisible();
  await place(await createTask('Saw wood'), doing);
  await expect(links).toHaveText(['Saw wood']);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.board-drop')).toHaveCount(0);
  await page.route('**/cards/*/move', (route) => route.abort(), { times: 1 });
  await source.dragTo(target);
  await expect(page.getByText(en.toast.notSaved)).toBeVisible();
  const original = main.getByRole('region', { name: 'To do', exact: true }).getByRole('link');
  await expect(original).toHaveText(['Order paint', 'Measure']);
  await source.dragTo(main.getByRole('link', { name: 'Measure' }), {
    targetPosition: { x: 10, y: 32 },
  });
  await expect(original).toHaveText(['Measure', 'Order paint']);
  await source.dragTo(target);
  await expect(links).toHaveText(['Order paint', 'Saw wood']);
  await expect(original).toHaveText(['Measure']);
});

test('phone list reflects board completion without duplicating tasks', async ({ page }, info) => {
  test.skip(!phone(info), 'Phone layout');
  const {
    columns: [todo, , done],
  } = await createBoard('Renovation');
  const task = await createTask('Order paint');
  await place(task, todo);
  const card = await pb
    .collection('cards')
    .getFirstListItem(pb.filter('task = {:id}', { id: task.id }));
  await pb.send(`/api/taskroom/cards/${card.id}/move`, {
    method: 'POST',
    body: { column: done.id },
  });
  const main = await openProject(page);
  await main.getByRole('button', { name: /^Done/ }).click();
  await expect(main.getByRole('link', { name: /Order paint/ })).toHaveCount(1);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-78-list.png` });
});

test('previews the remembered waiting position and puts the newest completion first', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Mouse only');
  const {
    board,
    columns: [todo, , done],
  } = await createBoard('Renovation');
  const waiting = await createColumn(board.id, 'Approval', 'waiting');
  const earlier = await createTask('Design');
  await place(earlier, todo);
  await pb.collection('tasks').update(earlier.id, { status: 'done' });
  await place(await createTask('Timber'), waiting);
  await place(await createTask('Paint'), todo);
  await place(await createTask('Lighting'), waiting);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const paint = main.getByRole('link', { name: 'Paint' });
  const column = (name: string) => main.getByRole('region', { name, exact: true });
  await paint.hover();
  await page.mouse.down();
  await column(waiting.name).getByRole('heading').hover();
  await expect(column(waiting.name).locator('li.board-drop + li')).toContainText('Lighting');
  await page.screenshot({ path: `${shots}/${info.project.name}-78-drag.png` });
  await page.mouse.up();
  await expect(column(waiting.name).getByRole('link')).toHaveText(['Timber', 'Paint', 'Lighting']);
  await atRest(page);
  await paint.dragTo(column(done.name).getByRole('link'));
  await expect(column(done.name).getByRole('link')).toHaveText(['Paint', 'Design']);
  // The newest one: the move to waiting before may still offer its own Undo (#138).
  await page.getByRole('button', { name: en.toast.undo, exact: true }).last().click();
  await expect(column(waiting.name).getByRole('link')).toHaveText(['Timber', 'Paint', 'Lighting']);
});

test('card arrivals follow animation strength and reduced motion', async ({ page }, info) => {
  test.skip(phone(info), 'Phone board follows in #80');
  const {
    board,
    columns: [todo, doing],
  } = await createBoard('Renovation');
  await place(await createTask('Measure'), todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  await page.evaluate(() => {
    document.addEventListener('animationstart', (event) => {
      if (
        event.target instanceof Element &&
        event.target.matches('.board-card') &&
        event.animationName === 'row-appear'
      ) {
        document.body.dataset.arrival = 'yes';
      }
    });
  });
  for (const [index, strength] of ['subtle', 'normal', 'strong', 'reduced'].entries()) {
    await page.evaluate((value) => {
      delete document.body.dataset.arrival;
      document.documentElement.dataset.animationStrength = value === 'reduced' ? 'strong' : value;
    }, strength);
    if (strength === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
    const name = index % 2 === 0 ? doing.name : todo.name;
    await main.getByRole('button', { name: en.boards.cardActions('Measure') }).click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
    await expect(main.getByRole('region', { name, exact: true }).getByRole('link')).toHaveText(
      'Measure',
    );
    await atRest(page);
    if (strength === 'reduced')
      await expect(page.locator('body')).not.toHaveAttribute('data-arrival', 'yes');
    else await expect(page.locator('body')).toHaveAttribute('data-arrival', 'yes');
  }
});

test('retries only the missing card after a remote title change', async ({ page }, info) => {
  test.skip(phone(info), 'Phone board follows in #80');
  await createBoard('Renovation');
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  const todo = main.getByRole('region', { name: 'To do', exact: true });
  await todo.getByRole('button', { name: en.projects.addTask }).click();
  const input = todo.getByPlaceholder(en.boards.newOrExisting);
  await input.fill('Order paint');
  await page.route('**/api/taskroom/cards', (route) => route.abort(), { times: 1 });
  await input.press('Enter');
  await expect(todo.getByRole('alert')).toBeVisible();
  const task = await pb
    .collection('tasks')
    .getFirstListItem(pb.filter('project = {:project}', { project }));
  await pb.collection('tasks').update(task.id, { title: 'Order blue paint' });
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(todo.getByRole('link')).toHaveText('Order blue paint');
  expect((await pb.collection('tasks').getOne(task.id)).title).toBe('Order blue paint');

  await input.fill('Measure the room');
  await page.route('**/api/taskroom/cards', (route) => route.abort(), { times: 1 });
  await todo.getByText(en.boards.newTask, { exact: true }).click();
  await expect(todo.getByRole('alert')).toBeVisible();
  await input.fill('Measure');
  await todo.getByRole('button', { name: 'Measure the room', exact: true }).click();
  await expect(todo.getByRole('link')).toHaveText(['Order blue paint', 'Measure the room']);

  // Correcting the title after a failure renames the saved task instead of adding another one.
  await todo.getByRole('button', { name: en.projects.addTask }).click();
  await input.fill('Buy shelvs');
  await page.route('**/api/taskroom/cards', (route) => route.abort(), { times: 1 });
  await input.press('Enter');
  await expect(todo.getByRole('alert')).toBeVisible();
  await input.fill('Buy shelves');
  await todo.getByRole('button', { name: en.inbox.retry, exact: true }).click();
  await expect(input).toHaveValue('');
  await expect(todo.getByRole('link')).toHaveText([
    'Order blue paint',
    'Measure the room',
    'Buy shelves',
  ]);
  const saved = await pb
    .collection('tasks')
    .getFullList({ filter: pb.filter('project = {:project}', { project }) });
  expect(saved).toHaveLength(3);
});

test('a dropped card stays in its new place while the server answers', async ({ page }, info) => {
  test.skip(phone(info), 'Mouse only');
  const {
    columns: [todo],
  } = await createBoard('Renovation');
  await place(await createTask('Paint'), todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/cards/*/move', async (route) => {
    await held;
    await route.continue();
  });
  const doing = main.getByRole('region', { name: 'Doing', exact: true });
  try {
    await main.getByRole('link', { name: 'Paint' }).dragTo(doing.getByRole('heading'));
    const slot = await doing.locator('.board-drop').boundingBox();
    const card = await main.locator('.board-card').boundingBox();
    expect(card?.x).toBeCloseTo(slot?.x ?? 0, 0);
    expect(card?.y).toBeCloseTo(slot?.y ?? 0, 0);
  } finally {
    release();
  }
  await expect(doing.getByRole('link')).toHaveText('Paint');
  await expect(main.locator('.board-drop, [data-held]')).toHaveCount(0);
  await expect(main.locator('.board-card')).toHaveCount(1);
});

test('undo removal respects a changed column', async ({ page }, info) => {
  test.skip(phone(info), 'Phone board follows in #80');
  const {
    columns: [todo],
  } = await createBoard('Renovation');
  const task = await createTask('Measure');
  await place(task, todo);
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  await main.getByRole('button', { name: en.boards.cardActions(task.title) }).click();
  await page.getByRole('menuitem', { name: en.boards.remove }).click();
  const undo = page.getByRole('button', { name: en.toast.undo, exact: true });
  await expect(undo).toBeVisible();
  await pb.collection('columns').update(todo.id, { sets: 'waiting' });
  await undo.click();
  await expect(page.getByText(en.toast.cardRestoreUnavailable)).toBeVisible();
  expect((await pb.collection('tasks').getOne(task.id)).availability).toBe('available');
  await expect(main.getByRole('link', { name: task.title })).toHaveCount(0);
});

test('keeps the newest slot in Done during a remote completion', async ({ page }, info) => {
  test.skip(phone(info), 'Mouse only');
  const {
    columns: [todo],
  } = await createBoard('Renovation');
  const remote = await createTask('Measure');
  await place(remote, todo);
  await place(await createTask('Paint'), todo);
  const old = await createTask('Plan');
  await place(old, todo);
  await pb.collection('tasks').update(old.id, { status: 'done' });
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Renovation' }).click();
  const done = main.getByRole('region', { name: 'Done', exact: true });
  await main.getByRole('link', { name: 'Paint' }).hover();
  await page.mouse.down();
  await done.getByRole('heading').hover();
  await expect(done.locator('.board-drop + li')).toContainText('Plan');
  await pb.collection('tasks').update(remote.id, { status: 'done' });
  await expect(done.getByRole('link')).toHaveText(['Measure', 'Plan']);
  await expect(done.locator('.board-drop + li')).toContainText('Measure');
  await page.mouse.up();
  await expect(done.getByRole('link')).toHaveText(['Paint', 'Measure', 'Plan']);
  await expect(main.locator('[data-card]')).toHaveCount(3);
});

test('ignores a drop on the sidebar when a column is scrolled out of view', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Mouse only');
  const {
    board,
    columns: [, doing],
  } = await createBoard('Renovation');
  await createColumn(board.id, 'Review');
  await createColumn(board.id, 'Approval');
  await place(await createTask('Measure'), doing);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  const columns = main.locator('.board-columns');
  await columns.evaluate((element) => {
    element.scrollLeft = 252;
  });
  const hidden = await main.locator('.board-column').first().boundingBox();
  const bounds = await columns.boundingBox();
  if (!hidden || !bounds) throw new Error('Missing columns');
  expect(hidden.x + hidden.width / 2).toBeLessThan(bounds.x);
  const source = main.getByRole('link', { name: 'Measure' });
  await source.hover();
  await page.mouse.down();
  await page.mouse.move(hidden.x + hidden.width / 2, hidden.y + 20);
  await expect(page.locator('[data-held]')).toHaveCount(1);
  await expect(main.locator('.board-drop')).toHaveCount(0);
  await page.mouse.up();
  await expect(
    main.getByRole('region', { name: 'Doing', exact: true }).getByRole('link'),
  ).toHaveText('Measure');
});

test('refreshes board details when reopening a completed task from search', async ({
  page,
}, info) => {
  const { board, columns } = await createBoard('Renovation');
  const task = await createTask('Archive the measurements');
  await place(task, columns[0]);
  await pb.collection('tasks').update(task.id, { status: 'done' });
  await signIn(page, email, password);
  const main = page.getByRole('main');
  const sidebar = page.getByRole('navigation');
  async function openDetails() {
    await sidebar.getByRole('searchbox').fill(task.title);
    await sidebar.getByRole('link', { name: new RegExp(task.title) }).click();
    if (phone(info)) await main.getByRole('button', { name: en.inspector.title }).click();
    const context = phone(info) ? page.getByRole('dialog') : main.getByRole('complementary');
    await context.getByRole('button', { name: en.details.title }).click();
    return context.locator('.task-details-boards dd');
  }

  await expect(await openDetails()).toHaveText('Renovation · Done');
  if (phone(info)) {
    await page.keyboard.press('Escape');
    await main.getByRole('link', { name: en.task.back }).click();
  } else {
    await sidebar.getByRole('link', { name: /^Inbox/ }).click();
  }
  await sidebar.getByRole('searchbox').press('Escape');
  await expect(main.locator('.task-details-boards')).toHaveCount(0);
  await pb.collection('boards').update(board.id, { name: 'Workshop plans' });
  await expect(await openDetails()).toHaveText('Workshop plans · Done');
});

test('Complete in the board keeps the task open and offers Reopen', async ({ page }, info) => {
  test.skip(phone(info), 'Side by side on desktop');
  const { board, columns } = await createBoard('Review');
  const task = await createTask('Select materials');
  await place(task, columns[0]);
  const main = await openProject(page);
  await main.getByRole('tab', { name: board.name }).click();
  await main.getByRole('tabpanel').getByRole('link', { name: task.title }).click();
  const side = main.getByRole('complementary');
  const button = side.getByRole('button', { name: en.task.complete, exact: true });
  await atRest(page);
  const before = await button.boundingBox();
  await button.press('Enter');
  await expect(side.locator('.task-status .status-pill')).toHaveText(en.task.done);
  await expect(button.locator('svg')).toBeVisible();
  expect(await button.boundingBox()).toEqual(before);
  const reopen = side.getByRole('button', { name: en.task.reopen });
  await expect(reopen).toBeFocused();
  await reopen.click();
  await expect(button).toBeEnabled();
});

test('Complete beside the matrix shows the check, keeps the task open and removes its card', async ({
  page,
}, info) => {
  test.skip(phone(info), 'Side by side on desktop');
  const task = await createTask('Select materials');
  const matrix = id();
  await pb.send('/api/taskroom/matrices', {
    method: 'POST',
    body: { id: matrix, name: 'Priorities', project },
  });
  await pb.send('/api/taskroom/matrix-cards', {
    method: 'POST',
    body: { id: id(), task: task.id, matrix, quadrant: 'plan' },
  });
  const main = await openProject(page);
  await main.getByRole('tab', { name: 'Priorities' }).click();
  const card = main.getByRole('tabpanel').getByRole('link', { name: task.title });
  await card.click();
  const side = main.getByRole('complementary');
  const button = side.getByRole('button', { name: en.task.complete, exact: true });
  await button.press('Enter');
  await expect(button.locator('svg')).toBeVisible();
  await expect(card).toHaveCount(0);
  const reopen = side.getByRole('button', { name: en.task.reopen });
  await expect(reopen).toBeFocused();
  await reopen.click();
  await expect(button).toBeEnabled();
  await expect(card).toHaveAttribute('aria-current', 'true');

  // Removing the place closes the task, as on a board.
  await main.getByRole('button', { name: en.boards.cardActions(task.title) }).press('Enter');
  await page.getByRole('menuitem', { name: en.boards.removeMatrixCard }).click();
  await expect(side).toHaveCount(0);
});

test('matrix keeps places through moves, completion and undo on both layouts', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const mobile = phone(info);
  if (!mobile) await page.setViewportSize({ width: 1440, height: 900 });
  const long = 'Workshop renovation and installation of new shelves';
  await createBoard(long);
  const first = await createTask('Measure the walls');
  const second = await createTask('Choose shelves');
  const main = await openProject(page);
  const plus = main.getByRole('button', { name: en.boards.addTool });
  const entry = (name: string) =>
    page.getByRole(mobile ? 'button' : 'menuitem', { name, exact: true });
  await plus.click();
  await entry(en.boards.tools.matrix.name).click();
  const input = page.getByLabel(en.boards.tools.matrix.nameField);
  await expect(input).toHaveValue(en.boards.tools.matrix.name);
  await saveName(page, 'Priorities', en.boards.tools.matrix.nameField);
  const tab = main.getByRole('tab', { name: 'Priorities' });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  const group = (name: string) => main.getByRole('region', { name, exact: true });
  const { do_first, plan, maybe_never } = en.boards.quadrants;
  const card = (title: string) => main.getByRole('tabpanel').getByRole('link', { name: title });
  for (const [target, task] of [
    [do_first, first],
    [plan, second],
  ] as const) {
    await group(target).getByRole('button', { name: en.projects.addTask }).click();
    await page.locator('.board-choices').getByRole('button', { name: task.title }).click();
    await expect(card(task.title)).toBeVisible();
  }
  await group(do_first).getByRole('button', { name: en.projects.addTask }).click();
  const add = page.getByRole('textbox', { name: en.boards.newOrExisting });
  // Too long stays in the field and is not saved (#144).
  const tooLong = 'x'.repeat(501);
  await add.fill(tooLong);
  await expect(page.getByText(en.inputTooLong(500))).toBeVisible();
  await add.press('Enter');
  await expect(add).toHaveValue(tooLong);
  await expect(group(do_first).getByRole('link')).toHaveCount(1);
  await add.fill('Clear the floor');
  await add.press('Enter');
  await expect(card('Clear the floor')).toBeVisible();
  await page.keyboard.press('Escape');
  await createBoard('Shopping');
  await expect(main.getByRole('tab', { name: 'Shopping' })).toBeVisible();
  if (mobile) {
    const label = main.getByRole('tab', { name: long }).locator('span');
    expect(await label.evaluate((el) => el.scrollWidth > el.clientWidth)).toBeTruthy();
  }
  for (const appearance of ['light', 'dark']) {
    await page.evaluate((value) => localStorage.setItem('taskroom.appearance', value), appearance);
    await page.reload();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(card(first.title)).toBeVisible();
    if (!mobile) await page.mouse.move(5, 5);
    await atRest(page);
    const path = `${shots}/${info.project.name}-142-${appearance}`;
    await page.screenshot({ path: path + '-matrix.png' });
    await plus.click();
    await expect(entry(en.boards.tools.matrix.name)).toBeVisible();
    await atRest(page);
    await page.screenshot({ path: path + '-menu.png' });
    await page.keyboard.press('Escape');
  }
  if (!mobile) {
    await card('Clear the floor').dragTo(card(first.title), { targetPosition: { x: 10, y: 2 } });
    await expect(group(do_first).getByRole('link')).toHaveText(['Clear the floor', first.title]);
    // A quick flick: the browser reports only where the mouse was released.
    const from = (await card(first.title).boundingBox())!;
    const to = (await group(maybe_never).boundingBox())!;
    await page.evaluate(() =>
      window.addEventListener(
        'pointerdown',
        ({ pointerId }) => (document.body.dataset.pointer = String(pointerId)),
        { once: true, capture: true },
      ),
    );
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.evaluate(
      ([clientX, clientY]) =>
        document.body.dispatchEvent(
          new PointerEvent('pointerup', {
            pointerId: Number(document.body.dataset.pointer),
            bubbles: true,
            clientX,
            clientY,
          }),
        ),
      [to.x + to.width / 2, to.y + to.height / 2] as const,
    );
    await expect(group(maybe_never).getByText(first.title)).toBeVisible();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2);
    await page.mouse.up();
  }
  const actions = main.getByRole('button', { name: en.boards.cardActions(first.title) });
  await actions.press('Enter');
  await page.getByRole(mobile ? 'button' : 'menuitemradio', { name: plan, exact: true }).click();
  await expect(group(plan).getByText(first.title)).toBeVisible();
  await card(first.title).click();
  if (mobile) {
    await expect(main.getByRole('heading', { name: en.task.rename(first.title) })).toBeVisible();
    await main.getByRole('link', { name: en.task.back }).click();
  } else {
    const side = main.getByRole('complementary');
    await side.getByRole('button', { name: en.details.title }).click();
    await expect(side.getByText(en.boards.place('Priorities', plan))).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await pb.collection('tasks').update(first.id, { status: 'done' });
  await expect(card(first.title)).toHaveCount(0);
  await pb.collection('tasks').update(first.id, { status: 'open' });
  await expect(group(plan).getByText(first.title)).toBeVisible();
  await actions.press('Enter');
  await entry(en.boards.removeMatrixCard).click();
  await expect(card(first.title)).toHaveCount(0);
  const undo = page.getByRole('button', { name: en.toast.undo, exact: true }).last();
  await undo.click();
  await expect(card(first.title)).toBeVisible();
  await main.getByRole('button', { name: en.boards.tools.matrix.actions('Priorities') }).click();
  await entry(en.boards.tools.matrix.rename).click();
  await saveName(page, 'Next steps', en.boards.tools.matrix.nameField);
  await main.getByRole('button', { name: en.boards.tools.matrix.actions('Next steps') }).click();
  await entry(en.boards.tools.matrix.delete).click();
  await page.getByRole('dialog').getByRole('button', { name: en.task.delete, exact: true }).click();
  const renamed = main.getByRole('tab', { name: 'Next steps' });
  await expect(renamed).toHaveCount(0);
  await undo.click();
  await renamed.click();
  await expect(group(plan).getByText(first.title)).toBeVisible();
  await expect(main.getByRole('tab')).toHaveText([en.boards.list, long, 'Next steps', 'Shopping']);
  const colors = await group(plan).evaluate((element) => {
    const { dataset } = document.documentElement;
    dataset.accentColor = 'blue';
    dataset.columnStyle = 'lines';
    return ['normal', 'subtle', 'strong'].map((strength) => {
      dataset.colorStrength = strength;
      return getComputedStyle(element).backgroundColor;
    });
  });
  expect(colors[0]).toBe(colors[2]);
  expect(colors[1]).not.toBe(colors[0]);
  if (mobile) {
    // The tab is still growing back from the tap.
    await atRest(page);
    for (const control of [
      plus,
      renamed,
      actions,
      group(plan).getByRole('button', { name: en.projects.addTask }),
    ]) {
      const box = await control.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  }
});

test('matrix warns before a move and names each lost place', async ({ page }, info) => {
  const other = await pb.collection('projects').create({ owner, name: 'Garden', area: 'work' });
  projects.push(other.id);
  const task = await createTask('Choose shelves');
  for (const name of ['Priorities', 'Next steps']) {
    const matrix = id();
    await pb.send('/api/taskroom/matrices', {
      method: 'POST',
      body: { id: matrix, name, project },
    });
    await pb.send('/api/taskroom/matrix-cards', {
      method: 'POST',
      body: { id: id(), task: task.id, matrix, quadrant: 'plan' },
    });
  }
  const main = await openProject(page);
  await main.getByRole('link', { name: new RegExp(task.title) }).click();
  if (phone(info)) await main.getByRole('button', { name: en.inspector.title }).click();
  const context = phone(info) ? page.getByRole('dialog') : main.getByRole('complementary');
  await context.getByRole('button', { name: en.details.title }).click();
  await expect(context.locator('.task-details-boards dd')).toHaveText([
    'Priorities · Plan',
    'Next steps · Plan',
  ]);
  if (phone(info)) await page.keyboard.press('Escape');
  await main.getByRole('button', { name: en.move.title, exact: true }).click();
  await page.getByRole('button', { name: 'Garden', exact: true }).click();
  const warning = page.locator('.move-confirm');
  for (const name of ['Priorities', 'Next steps'])
    await expect(warning).toContainText(en.move.leavesMatrix(name));
  await warning.getByRole('button', { name: en.move.title }).click();
  await expect(main.locator('.task-breadcrumb')).toContainText('Garden');
  await expect(context.locator('.task-details-boards')).toHaveCount(0);
});
