/// <reference lib="dom" />

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { requestsDone } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Area filter, flache Inbox, Projektsymbol und Rückkehr an die Spitze', async ({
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

    const projectRecords = '**/api/collections/projects/records**';
    await page.route(projectRecords, (route) => route.fulfill({ status: 503, json: {} }));
    await signIn(page, email, password);

    const filters = page.getByRole('group', { name: en.areaFilter.label });
    const area = (label: string) => filters.getByRole('button', { name: label, exact: true });
    const { all, work: workArea, personal, side_projects: sideProjects } = en.areaFilter.options;
    const inbox = page.locator('section[aria-labelledby="inbox-heading"] > ul');
    const titles = inbox.locator('.task-row-content > .task-row-title');
    const projectLabel = inbox.locator('.task-row-project', { hasText: projectName });
    const doneToggle = page.getByRole('button', { name: en.doneList.title });

    await expect(area(all)).toHaveAttribute('aria-pressed', 'true');
    await expect(titles).toHaveText([
      'Review proposal',
      'Call back',
      'Plan home lab',
      'Buy groceries',
    ]);
    await expect(inbox.getByRole('heading')).toHaveCount(0);
    const projectError = page.getByRole('alert').filter({ hasText: en.inbox.projectsLoadFailed });
    await expect(projectError).toBeVisible();
    await expect(projectLabel).toHaveCount(0);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-9-project-load-error.png` });
    await page.unroute(projectRecords);
    await projectError.getByRole('button', { name: en.inbox.retry }).click();
    await expect(projectError).toHaveCount(0);
    const projectSymbol = projectLabel.locator('.project-symbol');
    await expect(projectLabel.locator('xpath=ancestor::li[1]')).toHaveAttribute(
      'data-project-color',
      'blue',
    );
    const projectBlue = await projectSymbol.evaluate((symbol) => {
      const reference = document.createElement('span');
      reference.style.color = 'var(--project-text)';
      symbol.append(reference);
      const color = getComputedStyle(reference).color;
      reference.remove();
      return color;
    });
    await expect(projectSymbol).toHaveCSS('color', projectBlue);
    await expect(inbox.locator('.task-row-project')).toHaveCount(1);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-9-area-filter.png` });

    await area(workArea).click();
    await expect(titles).toHaveText(['Review proposal']);
    await doneToggle.click();
    await expect(page.getByRole('link', { name: 'Send invoice Work', exact: true })).toBeVisible();

    await area(personal).click();
    await expect(titles).toHaveText(['Buy groceries']);
    await expect(page.getByRole('link', { name: 'Send invoice Work', exact: true })).toHaveCount(0);
    await area(sideProjects).click();
    await requestsDone(page);
    await page.reload();
    await expect(area(sideProjects)).toHaveAttribute('aria-pressed', 'true');
    await expect(titles).toHaveText(['Plan home lab']);

    await area(all).click();
    await expect(inbox.getByRole('link', { name: 'Call back', exact: true })).toBeVisible();

    await createTask('Water plants', { area: 'personal' });
    await createTask('Finish brief', { area: 'work' });
    await requestsDone(page);
    await page.reload();
    await area(workArea).click();
    await expect(titles).toHaveText(['Finish brief', 'Review proposal']);
    await inbox.getByRole('link', { name: 'Finish brief Work', exact: true }).click();
    await page.getByRole('button', { name: en.task.complete, exact: true }).click();
    await expect(page.getByRole('status')).toContainText(en.toast.completed);

    if (info.project.name.includes('phone')) {
      await expect(page).toHaveURL('/');
      await inbox.getByRole('link', { name: /Review proposal/ }).click();
    }

    const taskTitle = page.getByRole('button', { name: en.task.rename('Review proposal') });
    await expect(taskTitle).toHaveText('Review proposal');
    await page.getByRole('button', { name: en.task.more }).click();
    const deleteRole = info.project.name.includes('phone') ? 'button' : 'menuitem';
    await page.getByRole(deleteRole, { name: en.task.delete, exact: true }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('status')).toContainText(en.toast.deleted);
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await projects.delete(project.id);
  }
});
