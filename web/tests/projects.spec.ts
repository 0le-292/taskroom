import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Projects anlegen, umbenennen, färben und nur ohne Tasks löschen', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const createdIds: string[] = [];
  const taskIds: string[] = [];
  const name = `Customer portal ${'🚀'.repeat(51)}`;
  const renamed = 'Customer website';
  const phone = info.project.name.includes('phone');
  const projectDialog = page.getByTestId('project-dialog');
  const openActions = (title: string) =>
    page.getByRole('button', { name: en.projects.actions(title) }).click();
  const action = (label: string) =>
    page.getByRole(phone ? 'button' : 'menuitem', { name: label, exact: true });

  async function seedTask(title: string, project: string, fields: Record<string, string> = {}) {
    const task = await tasks.create({
      owner: user.id,
      title,
      project,
      status: 'open',
      availability: 'available',
      ...fields,
    });
    taskIds.push(task.id);
    return task.id;
  }

  try {
    const initialProjects = await projects.getFullList({ sort: '+created,+id' });
    const initialCount = initialProjects.length;
    const palette = ['blue', 'green', 'violet', 'amber', 'rose', 'teal', 'orange', 'lime'];
    const lastColor = initialProjects.at(-1)?.color as string | undefined;
    const expectedColor =
      palette[((lastColor ? palette.indexOf(lastColor) : -1) + 1) % palette.length];
    const changedColor = expectedColor === 'teal' ? 'violet' : 'teal';

    await signIn(page, email, password);
    const sidebarProjects = page.getByRole('link', { name: /^Projects/ });
    await expect(sidebarProjects).toContainText(String(initialCount));
    await sidebarProjects.click();
    await page.getByRole('button', { name: en.projects.create }).click();
    await projectDialog.getByLabel(en.projects.name).fill(`  ${name}  `);
    await projectDialog.getByRole('radio', { name: en.areaFilter.options.work }).check();
    await projectDialog.getByRole('button', { name: en.projects.save }).click();

    await expect(projectDialog).toBeHidden();
    const project = await projects.getFirstListItem(pb.filter('name = {:name}', { name }));
    createdIds.push(project.id);
    expect(project.color).toBe(expectedColor);
    const work = page.getByRole('region', { name: en.areaFilter.options.work, exact: true });
    const customer = (title: string) => work.getByRole('link', { name: new RegExp(title) });
    await expect(customer(name).locator('.project-open')).toHaveText(en.projects.openCount(0));
    if (!phone) await expect(sidebarProjects).toContainText(String(initialCount + 1));

    await openActions(name);
    await action(en.projects.edit).click();
    await projectDialog.getByLabel(en.projects.name).fill(renamed);
    await projectDialog.getByRole('button', { name: en.projects.save }).click();
    await expect(customer(renamed)).toBeVisible();

    await openActions(renamed);
    await action(en.projects.edit).click();
    await projectDialog.getByRole('radio', { name: en.projects.colors[changedColor] }).check();
    await projectDialog.getByRole('button', { name: en.projects.save }).click();
    await expect(projectDialog).toBeHidden();
    expect((await projects.getOne(project.id)).color).toBe(changedColor);
    await expect(customer(renamed).locator('.project-symbol')).toBeVisible();
    await expect(
      customer(renamed).locator('xpath=ancestor-or-self::*[@data-project-color][1]'),
    ).toHaveAttribute('data-project-color', changedColor);

    await seedTask('Write brief', project.id);
    await seedTask('Await approval', project.id, { availability: 'waiting' });
    await seedTask('Review feedback', project.id, {
      availability: 'snoozed',
      snooze_date: 'tomorrow',
    });
    const personal = await projects.create({ owner: user.id, name: 'Home', area: 'personal' });
    const side = await projects.create({ owner: user.id, name: 'Workshop', area: 'side_projects' });
    createdIds.push(personal.id, side.id);
    const done = await seedTask('Completed draft', project.id);
    await tasks.update(done, { status: 'done' });
    const removed = await seedTask('Removed draft', project.id);
    await tasks.update(removed, { deleted_at: new Date().toISOString() });
    const receipt = await seedTask('Paid receipt', personal.id);
    await tasks.update(receipt, { status: 'done' });
    const trashed = await seedTask('Discarded note', side.id);
    await tasks.update(trashed, { deleted_at: new Date().toISOString() });
    await page.reload();

    await expect(customer(renamed).locator('.project-open')).toHaveText(en.projects.openCount(3));
    await expect(page.getByRole('region', { name: en.areaFilter.options.personal })).toContainText(
      'Home',
    );
    await expect(
      page.getByRole('region', { name: en.areaFilter.options.side_projects }),
    ).toContainText('Workshop');
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-12-projects.png` });

    for (const title of [renamed, 'Home', 'Workshop']) {
      const checked = page.waitForResponse(
        (response) =>
          response.url().includes('/api/collections/tasks/records') &&
          new URL(response.url()).searchParams.get('fields') === 'id',
      );
      await openActions(title);
      await checked;
      await expect(action(en.projects.delete)).toHaveCount(0);
      if (phone) await page.getByRole('button', { name: en.move.close }).click();
      else await page.keyboard.press('Escape');
    }

    await customer(renamed).click();
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: renamed })).toBeVisible();
    await expect(main.getByRole('link', { name: /Write brief/ })).toBeVisible();
    await expect(main.getByRole('link', { name: /Await approval/ })).toContainText(en.move.waiting);
    await expect(main.getByRole('link', { name: /Review feedback/ })).toContainText(
      en.move.snoozed,
    );
    await expect(main.getByRole('link', { name: /Completed draft|Removed draft/ })).toHaveCount(0);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-12-project.png` });

    const star = main.getByRole('button', { name: en.task.todayForTask('Write brief') });
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    const waitingRow = main.getByRole('listitem').filter({ hasText: 'Await approval' });
    await waitingRow.hover();
    await waitingRow.getByRole('button', { name: en.move.backToInbox }).click();
    await expect(waitingRow.getByRole('link')).not.toContainText(en.move.waiting);

    await main.getByRole('link', { name: /Await approval/ }).click();
    await expect(page.getByRole('button', { name: en.task.rename('Await approval') })).toHaveText(
      'Await approval',
    );
    const breadcrumb = main.locator('.task-breadcrumb');
    await expect(breadcrumb.getByRole('link', { name: renamed })).toBeVisible();
    if (phone) {
      await main.getByRole('button', { name: en.task.more }).click();
      const taskActions = page.getByRole('dialog', { name: en.task.more });
      await expect(taskActions.getByRole('button', { name: en.task.delete })).toBeVisible();
      await page.screenshot({ path: `${shots}/${info.project.name}-issue-12-task-actions.png` });
      await taskActions.getByRole('button', { name: en.move.close }).click();
      await page.getByRole('link', { name: en.task.back, exact: true }).click();
      await expect(main.getByRole('heading', { name: renamed })).toBeVisible();
      await page.getByRole('link', { name: en.task.back, exact: true }).click();
    } else {
      const inspector = main.getByRole('complementary', { name: en.inspector.title });
      await inspector.getByRole('button', { name: en.details.title }).click();
      const details = inspector.locator('.task-details');
      const assignment = details.getByRole('link', { name: renamed, exact: true });
      await expect(details.getByText(en.areaFilter.options.work, { exact: true })).toBeVisible();
      await page.screenshot({ path: `${shots}/${info.project.name}-issue-12-task-assignment.png` });
      await assignment.click();
      await expect(main.getByRole('heading', { name: renamed })).toBeVisible();
      await sidebarProjects.click();
    }
    await expect(main.getByRole('heading', { name: en.projects.title, exact: true })).toBeVisible();

    for (const id of taskIds) await tasks.update(id, { project: '' });
    const projectRecord = `**/api/collections/projects/records/${project.id}`;
    await page.route(projectRecord, async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }
      const saved = await route.fetch();
      expect(saved.ok()).toBe(true);
      await route.abort();
    });
    await openActions(renamed);
    await action(en.projects.delete).click();
    await projectDialog.getByRole('button', { name: en.projects.delete }).click();
    await expect(projectDialog.getByRole('alert')).toHaveText(en.projects.deleteFailed);
    await page.unroute(projectRecord);
    await projectDialog.getByRole('button', { name: en.projects.delete }).click();
    await expect(customer(renamed)).toHaveCount(0);
    createdIds.splice(createdIds.indexOf(project.id), 1);

    if (phone) {
      await page.getByRole('link', { name: en.task.back, exact: true }).click();
      await expect(sidebarProjects).toBeVisible();
    }
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    for (const id of createdIds) await projects.delete(id);
  }
});

test('Symbols, logos and progress survive a lost create response', async ({
  page,
  baseURL,
}, info) => {
  const phone = info.project.name.includes('phone');
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const name = `Release planning ${Date.now()}`;
  const filter = pb.filter('name = {:name}', { name });
  const dialog = page.getByTestId('project-dialog');
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const save = button(en.projects.save);
  const catalog = '**/symbols/catalog.json';
  let requests = 0;
  await page.route(catalog, async (route) => {
    requests++;
    await route.abort();
  });
  await signIn(page, email, password);
  await page.goto('/projects');
  const open = page.getByRole('button', { name: en.projects.create });
  await expect(open).toBeVisible();
  expect(requests).toBe(0);
  await open.click();
  await expect.poll(() => requests).toBe(1);
  const shot = async (label: string) => {
    await page.mouse.move(0, 0);
    await atRest(page);
    await page.screenshot({
      path: `${shots}/100-${info.project.name}-${label}.png`,
      animations: 'disabled',
    });
  };
  await shot('light');
  await button('house').click();
  await expect(button('house')).toHaveAttribute('aria-pressed', 'true');
  await button(en.projects.cancel).click();
  await page.unroute(catalog);
  await page.evaluate(() => localStorage.setItem('taskroom.appearance', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
  await open.click();
  await dialog.getByLabel(en.projects.name).fill(name);
  // The Area is fixed afterwards, so it has to be chosen.
  await expect(save).toBeDisabled();
  await dialog.getByLabel(en.areaFilter.options.personal).check();
  await expect(save).toBeEnabled();
  await dialog.getByLabel(en.projects.colors.lime).check();
  const search = dialog.getByPlaceholder(en.projects.searchSymbols);
  await search.fill('zzzz-no-match');
  await expect(dialog.getByText(en.projects.noSymbols)).toBeVisible();
  // One letter finds thousands of symbols. They follow while scrolling.
  const results = dialog.locator('.symbol-results');
  const found = results.getByRole('button');
  await search.fill('a');
  await expect(found).toHaveCount(120);
  await results.evaluate((list) => list.scrollTo(0, list.scrollHeight));
  await expect.poll(() => found.count()).toBeGreaterThan(120);
  await search.fill('git');
  await expect(results.locator('.symbol-grid button').first()).toHaveAccessibleName(/^git/);
  await expect(button('GitHub')).toBeVisible();
  await expect(button('git-branch')).toBeVisible();
  // Enter belongs to the search and must not save the project.
  await search.press('Enter');
  await expect(save).toBeEnabled();
  expect(await projects.getFullList({ filter })).toHaveLength(0);
  await shot('dark');
  await button('GitHub').click();
  const progress = dialog.getByLabel(en.projects.showProgress);
  await progress.uncheck();
  const records = '**/api/collections/projects/records**';
  try {
    await page.route(records, async (route) => {
      if (route.request().method() === 'POST') expect((await route.fetch()).ok()).toBe(true);
      await route.abort();
    });
    await save.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.getByLabel(en.projects.name)).toHaveValue(name);
    await expect(progress).not.toBeChecked();
    await expect(button('GitHub')).toHaveAttribute('aria-pressed', 'true');
    await page.unroute(records);
    await save.click();
    await expect(dialog).toBeHidden();
    const rows = await projects.getFullList({ filter });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      area: 'personal',
      color: 'lime',
      symbol: 'logo:github',
      hide_progress: true,
    });
    await page.reload();
    await expect(
      page.getByRole('link', { name: new RegExp(name) }).locator('[data-symbol="logo:github"]'),
    ).toBeVisible();
    // Without the catalog the saved logo stays the chosen one.
    await page.route(catalog, (route) => route.abort());
    await page.getByRole('button', { name: en.projects.actions(name) }).click();
    await page.getByRole(phone ? 'button' : 'menuitem', { name: en.projects.edit }).click();
    await expect(dialog.getByLabel(en.areaFilter.options.personal)).toHaveCount(0);
    await expect(progress).not.toBeChecked();
    await expect(button('github')).toHaveAttribute('aria-pressed', 'true');
    await expect(button('github').locator('[data-symbol="logo:github"]')).toBeVisible();
    await shot('edit');
    await button('house').click();
    await progress.check();
    await save.click();
    await expect(dialog).toBeHidden();
    expect(await projects.getOne(rows[0].id)).toMatchObject({
      symbol: 'lucide:house',
      hide_progress: false,
    });
  } finally {
    for (const row of await projects.getFullList({ filter })) await projects.delete(row.id);
  }
});
