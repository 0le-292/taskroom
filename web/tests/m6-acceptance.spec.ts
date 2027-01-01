/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { newPhoneContext } from './phone';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

const workshop = 'Werkstatt einrichten';
const board = 'Umbau';
const review = 'Review';
const waiting = en.move.waiting;
const [todo, doing, done] = en.boards.defaultColumns;
const measure = 'Grundriss ausmessen';
const paint = 'Boden streichen';
const inventory = 'Inventarliste schreiben';
const titles = [measure, paint, inventory];

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const inbox = (page: Page) => page.locator('section[aria-labelledby="inbox-heading"]');
const taskLink = (scope: Locator, title: string) =>
  scope.getByRole('link').filter({ has: scope.page().getByText(title, { exact: true }) });
const column = (panel: Locator, name: string) => panel.getByRole('region', { name, exact: true });

async function openWorkshop(page: Page) {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^Projects/ })
    .click();
  const main = page.getByRole('main');
  await taskLink(main, workshop).click();
  await expect(main.getByRole('heading', { name: workshop, exact: true })).toBeVisible();
}

async function saveName(page: Page, label: string, value: string) {
  const name = page.getByRole('dialog').getByRole('textbox', { name: label });
  await name.fill(value);
  await name.press('Enter');
  await expect(name).toBeHidden();
}

test('Abnahme M6: ein Board am PC und am Handy bearbeiten', async ({
  page: pc,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(60_000);

  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const project = await projects.create({ owner: user.id, name: workshop, area: 'side_projects' });
  try {
    for (const title of titles) {
      await tasks.create({
        owner: user.id,
        project: project.id,
        title,
        status: 'open',
        availability: 'available',
      });
    }

    const phoneContext = await newPhoneContext(browser, info);
    try {
      const phone = await phoneContext.newPage();
      const main = pc.getByRole('main');
      const panel = main.getByRole('tabpanel', { name: board, exact: true });
      const pcColumn = (name: string) => column(panel, name);
      const pcCard = (name: string, title: string) => taskLink(pcColumn(name), title);
      const listTab = main.getByRole('tab', { name: en.boards.list, exact: true });
      const boardTab = main.getByRole('tab', { name: board, exact: true });
      const shot = async (page: Page, name: string) => {
        await atRest(page);
        await page.screenshot({ path: `${shots}/${info.project.name}-81-${name}.png` });
      };

      await test.step('1 · PC: Board, Spalten und Karten anlegen', async () => {
        await signIn(pc, email, password);
        await openWorkshop(pc);
        await button(main, en.boards.addTool).click();
        await pc.getByRole('menuitem', { name: en.details.board, exact: true }).click();
        await saveName(pc, en.boards.boardName, board);
        for (const name of [review, waiting]) {
          await button(main, en.boards.boardActions(board)).click();
          await pc.getByRole('menuitem', { name: en.boards.newColumn, exact: true }).click();
          await saveName(pc, en.boards.columnName, name);
          // The new column shows even if it starts beyond the right edge.
          await expect(pcColumn(name)).toBeInViewport({ ratio: 0.9 });
        }
        await button(pcColumn(waiting), en.boards.columnActions(waiting)).click();
        await pc.getByRole('menuitemradio', { name: waiting, exact: true }).click();
        await expect(pcColumn(waiting)).toHaveAttribute('data-sets', 'waiting');

        const toDo = pcColumn(todo);
        for (const title of [measure, paint]) {
          await button(toDo, en.projects.addTask).click();
          await toDo.getByPlaceholder(en.boards.newOrExisting).fill(title);
          await button(toDo, title).click();
          await expect(pcCard(todo, title)).toBeVisible();
        }
        await expect(panel.getByRole('link')).toHaveText([measure, paint]);
      });

      await test.step('2 · PC: nach Doing und Review ziehen, Inbox und List prüfen', async () => {
        const inboxTask = taskLink(inbox(pc), measure);
        const listTask = taskLink(main, measure);
        await pcCard(todo, measure).dragTo(pcColumn(doing).getByRole('heading'));
        await expect(pcCard(doing, measure)).toBeVisible();
        const taskPath = await inboxTask.getAttribute('href');
        expect(taskPath).toMatch(/^\/tasks\/[^/]+$/);
        await expect(pcCard(doing, measure)).toHaveAttribute(
          'href',
          `${taskPath}?fromProject=${project.id}`,
        );
        await expect(inboxTask.getByRole('img', { name: en.task.inProgress })).toBeVisible();
        await listTab.click();
        await expect(listTask).toHaveAttribute('href', `${taskPath}?fromProject=${project.id}`);
        await expect(listTask).toContainText(en.task.inProgress);

        await boardTab.click();
        await pcCard(doing, measure).dragTo(pcColumn(review).getByRole('heading'));
        await expect(pcCard(review, measure)).toBeVisible();
        await expect(inboxTask.getByRole('img', { name: en.task.inProgress })).toHaveCount(0);
        await listTab.click();
        await expect(listTask).toBeVisible();
        await expect(listTask).not.toContainText(en.task.inProgress);
        await boardTab.click();
        await pc.mouse.move(0, 0);
        await shot(pc, 'pc-review');
      });

      await test.step('3 · Handy: Waiting und zurück, am PC nachvollziehen', async () => {
        await signIn(phone, email, password);
        const phoneTask = taskLink(inbox(phone), measure);
        await phoneTask.click();
        await button(phone.getByRole('main'), en.move.title).click();
        await button(phone.getByRole('dialog', { name: en.move.title }), waiting).click();
        await expect(phoneTask).toHaveCount(0);
        await expect(pcCard(waiting, measure)).toBeVisible();
        await expect(pcCard(review, measure)).toHaveCount(0);

        const group = phone.getByRole('region', { name: waiting, exact: true });
        await group.getByRole('button', { name: new RegExp(`^${waiting} \\d+$`) }).click();
        const waitingRow = group.getByRole('listitem').filter({
          has: phone.getByText(measure, { exact: true }),
        });
        await button(waitingRow, en.move.backToInbox).click();
        await expect(phoneTask).toBeVisible();
        await expect(pcCard(review, measure)).toBeVisible();
        await expect(pcCard(waiting, measure)).toHaveCount(0);
      });

      await test.step('4 · Handy: Karte über das Menü nach Done legen und Undo', async () => {
        await openWorkshop(phone);
        const phoneMain = phone.getByRole('main');
        await phoneMain.getByRole('tab', { name: board, exact: true }).click();
        const phoneBoard = phoneMain.getByRole('tabpanel', { name: board, exact: true });
        const columns = phoneBoard.getByRole('group', { name: en.boards.columns });
        await button(columns, `${review} 1`).tap();
        await expect(taskLink(column(phoneBoard, review), measure)).toBeVisible();
        const cardActions = en.boards.cardActions(measure);
        await button(column(phoneBoard, review), cardActions).tap();
        const sheet = phone.getByRole('dialog', { name: cardActions });
        await expect(sheet.getByText(en.boards.moveTo, { exact: true })).toBeVisible();
        await shot(phone, 'phone-move');
        await button(sheet, done).tap();

        // The newest one: step 3 may still offer its own Undo (#138).
        const undo = button(phone, en.toast.undo).last();
        await expect(undo).toBeVisible();
        await button(columns, `${done} 1`).tap();
        await expect(taskLink(column(phoneBoard, done), measure)).toBeVisible();
        await expect(pcCard(done, measure)).toBeVisible();
        await undo.tap();
        await button(columns, `${review} 1`).tap();
        await expect(taskLink(column(phoneBoard, review), measure)).toBeVisible();
        await expect(pcCard(review, measure)).toBeVisible();
        await expect(pcCard(done, measure)).toHaveCount(0);
      });

      await test.step('5 · PC: belegte Spalte und Board löschen, Tasks behalten', async () => {
        await button(pcColumn(review), en.boards.columnActions(review)).click();
        await pc.getByRole('menuitem', { name: en.boards.deleteColumn, exact: true }).click();
        await expect(pcColumn(review)).toHaveCount(0);
        await expect(pcCard(doing, measure)).toBeVisible();
        await expect(pcCard(todo, paint)).toBeVisible();

        await button(main, en.boards.boardActions(board)).click();
        await pc.getByRole('menuitem', { name: en.boards.deleteBoard, exact: true }).click();
        await button(pc.getByRole('dialog'), en.task.delete).click();
        await expect(boardTab).toHaveCount(0);
        await expect(main.locator('.project-task-list .task-row-link')).toHaveCount(titles.length);
        for (const title of titles) {
          await expect(taskLink(main.locator('.project-task-list'), title)).toBeVisible();
        }
      });
    } finally {
      await phoneContext.close();
    }
  } finally {
    for (const { id } of await tasks.getFullList({
      filter: pb.filter('project = {:project}', { project: project.id }),
    })) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await projects.delete(project.id);
  }
});
