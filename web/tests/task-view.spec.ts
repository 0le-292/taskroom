import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { visit } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const id = () => randomBytes(8).toString('hex').slice(0, 15);
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Task view in light and dark, with and without content', async ({ page, baseURL }, info) => {
  const phone = info.project.name.includes('phone');
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const owner = user.id;
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const projectName = 'Studio renovation';
  const project = await projects.create({
    owner,
    area: 'work',
    name: projectName,
    color: 'blue',
    symbol: 'lucide:briefcase',
  });
  const taskIds: string[] = [];

  async function createTask(title: string, fields: Record<string, string> = {}) {
    const task = await tasks.create({
      owner,
      title,
      status: 'open',
      availability: 'available',
      ...fields,
    });
    taskIds.push(task.id);
    return task.id;
  }

  try {
    const simple = await createTask('Pick up the parcel', { due_date: 'tomorrow' });
    await createTask('Order new fixtures', { project: project.id });
    const task = await createTask('Draw the floor plan', {
      project: project.id,
      due_date: 'today',
      note: 'Mark four areas: reception, office, storage and kitchen. Then review the plan.',
    });
    const needsPlan = await createTask('Arrange the furniture', { project: project.id });
    await pb.collection('blockers').create({ owner, task: needsPlan, blocker: task });
    const { columns } = await pb.send<{ columns: [{ id: string }, { id: string }] }>(
      '/api/taskroom/boards',
      {
        method: 'POST',
        body: {
          id: id(),
          name: 'Renovation',
          project: project.id,
          columns: en.boards.defaultColumns,
        },
      },
    );
    await pb.send('/api/taskroom/cards', {
      method: 'POST',
      body: { id: id(), task, column: columns[1].id },
    });
    await tasks.update(task, { today_mark: 'today' });
    for (const [position, title] of [
      'Mark the areas',
      'Assign the rooms',
      'Draw the plan',
      'File the plan',
    ].entries()) {
      await pb.collection('checklist_items').create({
        owner,
        task,
        title,
        position: position + 1,
        done: position < 2,
      });
    }
    await pb.collection('progress_updates').create({
      owner,
      task,
      text: 'Keep the kitchen in a separate area.',
    });

    await signIn(page, email, password);
    const main = page.getByRole('main');
    const checklist = main.getByRole('region', { name: en.checklist.title });
    const panel = page.getByRole(phone ? 'dialog' : 'complementary', { name: en.inspector.title });
    const actions = main.locator('.task-actions:visible');
    const root = page.locator('html');
    const shot = async (label: string) => {
      await page.mouse.move(0, 0);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await atRest(page);
      await page.screenshot({
        path: `${shots}/99-${info.project.name}-${label}.png`,
        animations: 'disabled',
      });
    };

    for (const appearance of ['light', 'dark']) {
      await page.evaluate(
        (value) => localStorage.setItem('taskroom.appearance', value),
        appearance,
      );
      await visit(page, `/tasks/${simple}`);
      await expect(root).toHaveAttribute('data-appearance', appearance);
      await expect(main.getByRole('button', { name: en.note.add, exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: en.checklist.add, exact: true })).toBeVisible();
      await expect(main.locator('.task-breadcrumb')).toHaveCount(0);
      if (!phone) {
        await panel.getByRole('button', { name: en.details.title }).click();
        await panel.getByRole('button', { name: en.progressUpdates.count('0') }).click();
      }
      await shot(`simple-${appearance}`);

      await visit(page, `/tasks/${task}`);
      await expect(checklist.getByText('2 of 4')).toBeVisible();
      await expect(actions.getByRole('button')).toHaveText(
        phone
          ? [en.inspector.title, en.move.title, en.task.complete]
          : [en.task.complete, en.move.title],
      );
      if (phone) {
        for (const button of await actions.getByRole('button').all()) {
          expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        }
        await expect(checklist.getByRole('heading')).toHaveCSS('font-size', '15px');
        await shot(`task-${appearance}`);
        await main.getByRole('button', { name: en.task.more, exact: true }).click();
        const menu = page.getByRole('dialog', { name: en.task.more });
        await expect(menu.getByRole('button', { name: en.task.delete })).toHaveCSS(
          'height',
          '48px',
        );
        await menu.getByRole('button', { name: en.move.close }).click();
        await actions.getByRole('button', { name: en.inspector.title, exact: true }).click();
      }

      await panel.getByRole('button', { name: en.details.title }).click();
      if (phone) {
        const add = panel.getByRole('button', { name: en.blockers.add, exact: true });
        await expect(add).toBeVisible();
        const bounds = await add.boundingBox();
        expect(bounds?.width).toBeGreaterThanOrEqual(44);
        expect(bounds?.height).toBeGreaterThanOrEqual(44);
      } else await panel.getByRole('button', { name: en.progressUpdates.count('1') }).click();
      const projectLink = panel.getByRole('link', { name: projectName, exact: true });
      await expect(projectLink).toBeVisible();
      await expect(panel.getByText(en.boards.place('Renovation', 'Doing'))).toBeVisible();
      await expect(panel.getByRole('link', { name: 'Arrange the furniture' })).toBeVisible();
      await shot(`${phone ? 'context' : 'task'}-${appearance}`);
      await projectLink.click();
      await expect(page).toHaveURL(`/projects/${project.id}`);
    }

    await visit(page, `/tasks/${task}`);
    const complete = actions.getByRole('button', { name: en.task.complete });
    const rust = await complete.evaluate((button) => getComputedStyle(button).backgroundColor);
    const normal = await checklist.evaluate((block) => getComputedStyle(block).backgroundColor);
    await page.evaluate(() => {
      localStorage.setItem('taskroom.accentColor', 'blue');
      localStorage.setItem('taskroom.colorStrength', 'subtle');
    });
    await page.reload();
    await expect(root).toHaveAttribute('data-color-strength', 'subtle');
    await expect(complete).not.toHaveCSS('background-color', rust);
    await expect(checklist).not.toHaveCSS('background-color', normal);
    await page.evaluate(() => localStorage.setItem('taskroom.colorStrength', 'strong'));
    await page.reload();
    await expect(root).toHaveAttribute('data-color-strength', 'strong');
    await expect(checklist).toHaveCSS('background-color', normal);
  } finally {
    for (const id of taskIds)
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    await projects.delete(project.id);
  }
});
