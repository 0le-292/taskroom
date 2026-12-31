import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { requestsDone } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const newId = () => randomBytes(8).toString('hex').slice(0, 15);
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('M8 Projects, List and Board in light and dark', async ({ page, baseURL }, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const owner = user.id;
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const projectIds: string[] = [];
  const taskIds: string[] = [];
  const phone = info.project.name.includes('phone');
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });

  async function project(name: string, area: string, color: string, symbol: string, hide = false) {
    const { id } = await projects.create({ owner, name, area, color, symbol, hide_progress: hide });
    projectIds.push(id);
    return id;
  }

  async function task(project: string, title: string, fields: Record<string, string> = {}) {
    const { id } = await tasks.create({
      owner,
      project,
      title,
      status: 'open',
      availability: 'available',
      ...fields,
    });
    taskIds.push(id);
    return id;
  }

  async function card(task: string, column: string) {
    await pb.send('/api/taskroom/cards', {
      method: 'POST',
      body: { id: newId(), task, column },
    });
  }

  async function shot(appearance: string, view: string) {
    if (!phone) await page.mouse.move(5, 5);
    await atRest(page);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: `${shots}/${info.project.name}-101-${appearance}-${view}.png` });
  }

  try {
    const office = await project('Office renovation', 'work', 'blue', 'lucide:briefcase');
    const training = await project('Training', 'work', 'violet', 'lucide:graduation-cap');
    const reports = await project('Monthly reporting', 'work', 'teal', 'lucide:file-text');
    const move = await project('Moving home', 'personal', 'amber', 'lucide:package');
    const household = await project('Household', 'personal', 'rose', 'lucide:house', true);
    const workshop = await project('Woodworking shop', 'side_projects', 'green', 'lucide:hammer');
    const garden = await project('Garden shed', 'side_projects', 'orange', 'lucide:trees');

    const planTitle = 'Draw the floor plan';
    const plan = await task(office, planTitle, {
      due_date: 'tomorrow',
      note: 'Measure the walls, doors and windows. Mark the power outlets and the new shelves.',
    });
    const dimensions = await task(office, 'Check the room dimensions', { due_date: 'tomorrow' });
    const cabinets = await task(office, 'Label the cabinet doors', { today_mark: 'today' });
    const furniture = await task(office, 'Position the furniture', { due_date: 'tomorrow' });
    const delivery = await task(office, 'Confirm the delivery');
    await task(office, 'Order paint samples', { status: 'done' });
    await task(office, 'Approve the layout', { status: 'done' });
    await task(training, 'Review the course material', { due_date: 'tomorrow' });
    await task(training, 'Book the training', { status: 'done' });
    await task(reports, 'Close the monthly report');
    await task(move, 'Reserve a moving van', { due_date: 'today' });
    await task(move, 'Pack the boxes', { availability: 'waiting' });
    await task(household, 'Do the weekly shopping');
    await task(workshop, 'Check the drill', { due_date: 'tomorrow' });
    await task(workshop, 'Oil the workbench');
    await task(garden, 'Seal the roof', { availability: 'snoozed', snooze_date: 'tomorrow' });
    await task(garden, 'Measure the roof', { status: 'done' });

    interface ColumnRecord {
      id: string;
    }
    const {
      board,
      columns: [todo, doing],
    } = await pb.send<{
      board: { id: string };
      columns: [ColumnRecord, ColumnRecord, ColumnRecord];
    }>('/api/taskroom/boards', {
      method: 'POST',
      body: {
        id: newId(),
        name: 'Renovation plan',
        project: office,
        columns: en.boards.defaultColumns,
      },
    });
    const review = await pb.collection('columns').create({
      id: newId(),
      owner,
      board: board.id,
      name: 'Review',
    });
    await card(furniture, todo.id);
    await card(delivery, todo.id);
    await tasks.update(delivery, { status: 'done' });
    await card(plan, doing.id);
    await card(cabinets, doing.id);
    await card(dimensions, review.id);
    await pb.collection('blockers').create({ owner, task: furniture, blocker: plan });

    for (const [position, title] of [
      'Measure the walls',
      'Draw the rooms',
      'Mark outlets',
      'Review layout',
    ].entries()) {
      await pb
        .collection('checklist_items')
        .create({ owner, task: plan, title, position, done: position < 2 });
    }

    // Both due dates were valid at capture time. Tomorrow, one is Today and one Overdue.
    await page.clock.setFixedTime(new Date(Date.now() + 86400000));
    await signIn(page, email, password);
    const main = page.getByRole('main');
    const root = page.locator('html');
    for (const appearance of ['light', 'dark']) {
      await page.evaluate((look) => {
        localStorage.setItem('taskroom.appearance', look);
        localStorage.removeItem('taskroom.columnStyle');
      }, appearance);
      await page.goto('/projects');
      await expect(root).toHaveAttribute('data-appearance', appearance);
      const officeLink = main.getByRole('link', { name: 'Office renovation', exact: true });
      await expect(officeLink).toContainText('3 of 7 done');
      await expect(
        main.getByRole('link', { name: new RegExp(`^${planTitle}`) }).locator('.progress-bar'),
      ).toHaveCount(0);
      await expect(main.getByText('Do the weekly shopping', { exact: true })).toBeVisible();
      await expect(
        main
          .getByRole('link', { name: /^Reserve a moving van/ })
          .locator('time[data-due="overdue"]'),
      ).toHaveCSS(
        'background-color',
        appearance === 'light' ? 'rgb(251, 228, 228)' : 'rgb(71, 37, 41)',
      );
      await shot(appearance, 'projects');

      await officeLink.click();
      await main.getByRole('tab', { name: en.boards.list, exact: true }).click();
      await expect(main.getByText(planTitle, { exact: true })).toBeVisible();
      // There is room for this title. The longer reason below it must not take the space away.
      const furnitureTitle = main.getByText('Position the furniture', { exact: true });
      expect(
        await furnitureTitle.evaluate((title) => title.scrollWidth - title.clientWidth),
      ).toBeLessThanOrEqual(0);
      await shot(appearance, 'list');

      await main.getByRole('tab', { name: 'Renovation plan', exact: true }).click();
      if (phone) {
        await main.getByRole('button', { name: /^To do/ }).click();
        await expect(main.getByText('Position the furniture', { exact: true })).toBeVisible();
        await shot(appearance, 'board');
      } else {
        const cardLink = main.getByRole('link', { name: new RegExp(`^${planTitle}`) });
        await expect(cardLink).toBeVisible();
        await shot(appearance, 'board');
        await cardLink.click();
        const taskPane = main.getByRole('complementary', { name: planTitle });
        await expect(taskPane).toBeVisible();
        await taskPane.getByRole('button', { name: en.details.title, exact: true }).click();
        await shot(appearance, 'board-task');

        await page.evaluate(() => localStorage.setItem('taskroom.columnStyle', 'lines'));
        await requestsDone(page);
        await page.reload();
        await expect(root).toHaveAttribute('data-column-style', 'lines');
        await expect(cardLink).toBeVisible();
        await shot(appearance, 'lines');
      }
    }

    // The sample also stays readable when project colors are toned down and the accent changes.
    await page.evaluate(() => {
      localStorage.setItem('taskroom.appearance', 'light');
      localStorage.setItem('taskroom.accentColor', 'blue');
      localStorage.setItem('taskroom.colorStrength', 'subtle');
    });
    await page.goto('/projects');
    await expect(root).toHaveAttribute('data-accent-color', 'blue');
    const officeBlock = main.locator('.project-row').filter({ hasText: 'Office renovation' });
    await expect(officeBlock).toHaveCSS('background-color', 'rgb(247, 245, 243)');
    await expect(officeBlock.getByText('3 of 7 done')).toBeVisible();
    await shot('subtle-blue', 'projects');

    await page.evaluate(() => localStorage.setItem('taskroom.colorStrength', 'strong'));
    await requestsDone(page);
    await page.reload();
    await expect(root).toHaveAttribute('data-color-strength', 'strong');
    await expect(officeBlock.locator('.project-preview .task-row').first()).toHaveCSS(
      'background-color',
      await officeBlock.evaluate((block) => getComputedStyle(block).backgroundColor),
    );
    await shot('strong-blue', 'projects');
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    for (const id of projectIds) await projects.delete(id);
  }
});
