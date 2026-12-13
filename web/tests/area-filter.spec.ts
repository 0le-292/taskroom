import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Area filter, flache Inbox, Projektpunkt und Rückkehr an die Spitze', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const projects = pb.collection('projects');
  const projectName = 'Website relaunch';
  const project = await projects.create({
    owner: user.id,
    name: projectName,
    area: 'work',
    color: 'blue',
  });
  const taskIds: string[] = [];

  async function createTask(title: string, fields: Record<string, string> = {}): Promise<string> {
    const task = await tasks.create({
      owner: user.id,
      title,
      status: 'open',
      availability: 'available',
      ...fields,
    });
    taskIds.push(task.id);
    return task.id;
  }

  try {
    const work = await createTask('Review proposal', { project: project.id });
    await tasks.update(work, { availability: 'waiting' });
    await createTask('Buy groceries', { area: 'personal' });
    await createTask('Plan home lab', { area: 'side_projects' });
    await createTask('Call back');
    // Zurückholen setzt inbox_at neu. created bleibt der älteste Zeitpunkt der Inbox.
    await tasks.update(work, { availability: 'available' });
    const done = await createTask('Send invoice', { area: 'work' });
    await tasks.update(done, { status: 'done' });

    await page.goto('/login');
    await page.getByLabel(en.login.email).fill(email);
    await page.getByLabel(en.login.password).fill(password);
    await page.getByRole('button', { name: en.login.submit }).click();

    const filters = page.getByRole('group', { name: en.areaFilter.label });
    const area = (label: string) => filters.getByRole('button', { name: label, exact: true });
    const { all, work: workArea, personal, side_projects: sideProjects } = en.areaFilter.options;
    const inbox = page.locator('#inbox-heading + ul');
    const titles = inbox.locator('.task-row-link > .task-row-title');
    const projectLabel = inbox.locator('.task-row-project', { hasText: projectName });
    const doneToggle = page.getByRole('button', { name: /^Done/ });

    await expect(area(all)).toHaveAttribute('aria-pressed', 'true');
    await expect(titles).toHaveText([
      'Review proposal',
      'Call back',
      'Plan home lab',
      'Buy groceries',
    ]);
    await expect(inbox.getByRole('heading')).toHaveCount(0);
    await expect(projectLabel.locator('.color-dot')).toHaveCSS(
      'background-color',
      'rgb(121, 168, 237)',
    );
    await expect(inbox.locator('.task-row-project')).toHaveCount(1);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-9-area-filter.png` });

    await area(workArea).click();
    await expect(titles).toHaveText(['Review proposal']);
    await doneToggle.click();
    await expect(page.getByRole('link', { name: 'Send invoice', exact: true })).toBeVisible();

    await area(personal).click();
    await expect(titles).toHaveText(['Buy groceries']);
    await expect(page.getByRole('link', { name: 'Send invoice', exact: true })).toHaveCount(0);
    await area(sideProjects).click();
    await page.reload();
    await expect(area(sideProjects)).toHaveAttribute('aria-pressed', 'true');
    await expect(titles).toHaveText(['Plan home lab']);

    await area(all).click();
    await expect(inbox.getByRole('link', { name: 'Call back', exact: true })).toBeVisible();
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await projects.delete(project.id);
  }
});
