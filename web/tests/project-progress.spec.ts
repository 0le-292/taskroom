import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { requestsDone } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const progressPath = '**/api/taskroom/project-progress';

interface ProjectRecord {
  id: string;
  name: string;
}

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Projects show live progress and stay usable without the progress response', async ({
  page,
  baseURL,
}, info) => {
  const otherDevice = new PocketBase(baseURL);
  const { record: user } = await otherDevice.collection('users').authWithPassword(email, password);
  const projects = otherDevice.collection('projects');
  const tasks = otherDevice.collection('tasks');
  const source = await projects.create<ProjectRecord>({
    owner: user.id,
    name: 'Renovation',
    area: 'work',
  });
  const target = await projects.create<ProjectRecord>({
    owner: user.id,
    name: 'Home care',
    area: 'personal',
    hide_progress: true,
  });
  const ids: string[] = [];
  const phone = info.project.name.includes('phone');

  async function add(title: string, fields: Record<string, string> = {}) {
    const { id } = await tasks.create({
      owner: user.id,
      title,
      project: source.id,
      status: 'open',
      availability: 'available',
      ...fields,
    });
    ids.push(id);
    return id;
  }

  try {
    const plan = await add('Plan the room');
    await add('Measure the shelves');
    const changed = await add('Pick the paint');
    await add('Await the quote', { availability: 'waiting' });
    await add('Choose a contractor', { status: 'done' });

    // The done task has aged out of the Workset, but still counts on the dashboard.
    await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400000));
    await signIn(page, email, password);
    await page.getByRole('link', { name: /^Projects/ }).click();
    const main = page.getByRole('main');
    const projectBlock = (name: string) =>
      main.locator('.project-row').filter({
        has: page.getByRole('link', { name, exact: true }),
      });
    const sourceBlock = projectBlock(source.name);
    const targetBlock = projectBlock(target.name);
    const sourceLink = sourceBlock.getByRole('link', { name: source.name, exact: true });
    await expect(sourceBlock.getByText('1 of 5 done')).toBeVisible();
    await expect(sourceBlock.getByText('4 open')).toBeVisible();
    await expect(sourceBlock.getByRole('button', { name: /^Complete/ })).toHaveCount(phone ? 1 : 2);
    await expect(sourceBlock.getByRole('link', { name: '2 more' })).toHaveCount(phone ? 0 : 1);
    await expect(targetBlock.getByText('0 open')).toBeVisible();
    await expect(targetBlock.locator('.progress-bar')).toHaveCount(0);

    // Keep the write in flight. The project must count the check immediately.
    let send: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (send = resolve));
    await page.route('**/api/collections/tasks/records/*', async (route) => {
      if (route.request().method() === 'PATCH') await held;
      await route.continue();
    });
    try {
      await sourceBlock
        .getByRole('button', { name: /^Complete/ })
        .first()
        .click();
      await expect(sourceBlock.getByText('2 of 5 done')).toBeVisible();
      await expect(sourceBlock.getByText('3 open')).toBeVisible();
    } finally {
      send();
    }
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(sourceBlock.getByText('1 of 5 done')).toBeVisible();

    // A separate login changes a task and the project setting while this dashboard stays open.
    await tasks.update(changed, { project: target.id });
    await expect(sourceBlock.getByText('1 of 4 done')).toBeVisible();
    await expect(targetBlock.getByText('1 open')).toBeVisible();
    await expect(targetBlock.getByText(/of .* done/)).toHaveCount(0);
    await projects.update(target.id, { hide_progress: false });
    await expect(targetBlock.getByText('0 of 1 done')).toBeVisible();

    await sourceLink.click();
    await expect(main.getByText('1 of 4 done')).toBeVisible();
    await expect(
      main.getByRole('button', { name: en.projects.actions(source.name) }),
    ).toBeVisible();
    // A remote completion and reopen must also move the row into and out of Done.
    const done = main.getByRole('region', { name: 'Done' });
    const steps = main.locator('.project-task-list');
    await expect(done.getByRole('button', { name: 'Done 1' })).toBeVisible();
    await tasks.update(plan, { title: 'Review the plan', status: 'done' });
    await expect(main.getByText('2 of 4 done')).toBeVisible();
    await expect(steps.getByText('Plan the room')).toHaveCount(0);
    await done.getByRole('button', { name: 'Done 2' }).click();
    await expect(done.getByText('Review the plan')).toBeVisible();
    await tasks.update(plan, { status: 'open' });
    await expect(done.getByText('Review the plan')).toHaveCount(0);
    await expect(steps.getByText('Review the plan')).toBeVisible();
    await tasks.update(plan, { title: 'Plan the room' });
    await expect(steps.getByText('Plan the room')).toBeVisible();

    await main.getByRole('link', { name: /Measure the shelves/ }).click();
    await main.getByRole('button', { name: en.task.more, exact: true }).click();
    await page
      .getByRole(phone ? 'button' : 'menuitem', { name: en.task.delete, exact: true })
      .click();
    await expect(main.getByText('1 of 3 done')).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(main.getByText('1 of 4 done')).toBeVisible();

    await main.getByRole('link', { name: /Measure the shelves/ }).click();
    await main.getByRole('button', { name: en.move.title, exact: true }).click();
    await page
      .getByRole(phone ? 'dialog' : 'region', { name: en.move.title })
      .getByRole('button', { name: target.name, exact: true })
      .click();
    await expect(
      main.locator('.task-breadcrumb').getByRole('link', { name: target.name, exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(main.getByText('1 of 3 done')).toBeVisible();

    await page.route(progressPath, (route) => route.abort());
    await requestsDone(page);
    await page.reload();
    await expect(main.getByRole('heading', { name: source.name })).toBeVisible();
    await expect(main.getByText('2 open')).toBeVisible();
    await expect(main.getByText(/of .* done/)).toHaveCount(0);
    await expect(main.locator('.project-heading-progress .progress-bar')).toHaveCount(0);
    await expect(main.getByRole('link', { name: /Plan the room/ })).toBeVisible();
    await expect(main.getByPlaceholder(en.projects.addTask)).toBeVisible();
  } finally {
    for (const id of ids)
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    await projects.delete(source.id);
    await projects.delete(target.id);
  }
});
