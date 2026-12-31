/// <reference lib="dom" />

import { expect, test, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

let pb: PocketBase;
let project: string;

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const owner = pb.authStore.record?.id;
  ({ id: project } = await pb
    .collection('projects')
    .create({ owner, name: 'Workshop', area: 'personal' }));
});

test.afterEach(async () => {
  const tasks = pb.collection('tasks');
  for (const task of await tasks.getFullList({
    filter: pb.filter('project = {:project}', { project }),
  })) {
    await tasks.update(task.id, { project: '', deleted_at: new Date().toISOString() });
  }
  await pb.collection('projects').delete(project);
});

async function openProject(page: Page, count: number) {
  await signIn(page, email, password);
  await page.getByRole('link', { name: /^Projects/ }).click();
  const link = page.getByRole('main').getByRole('link', { name: /Workshop/ });
  await expect(link.locator('.project-open')).toHaveText(en.projects.openCount(count));
  await link.click();
  return page.getByRole('main');
}

test('Add task keeps the draft and retries a lost reply only once', async ({ page }, info) => {
  const main = await openProject(page, 0);
  // Nothing done yet: no empty group (DESIGN.md 8.5).
  await expect(main.getByRole('region', { name: 'Done' })).toHaveCount(0);
  const input = main.getByPlaceholder('Add task');
  await input.fill('Measure the room');
  await page.route(
    '**/api/collections/tasks/records',
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort();
    },
    { times: 1 },
  );
  await input.press('Enter');
  await expect(main.getByRole('alert')).toHaveText(en.toast.notSaved);
  await expect(input).toHaveValue('Measure the room');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await input.fill('Paint the floor');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(main.getByRole('listitem')).toHaveCount(2);
  const records = await pb
    .collection('tasks')
    .getFullList<{ title: string }>({ filter: pb.filter('project = {:project}', { project }) });
  expect(records.map((task) => task.title).sort()).toEqual(['Measure the room', 'Paint the floor']);
  if (info.project.name.includes('phone')) {
    await main.getByRole('link', { name: en.task.back }).click();
    await main.getByRole('link', { name: en.task.back }).click();
  }
  await expect(
    page
      .locator('.sidebar-section[aria-labelledby="inbox-heading"]')
      .getByText('Measure the room', { exact: true }),
  ).toBeVisible();
});

test('Add task takes the next title while saving and keeps a failed one when leaving', async ({
  page,
}) => {
  const main = await openProject(page, 0);
  const input = main.getByPlaceholder('Add task');
  const creates = '**/api/collections/tasks/records';
  const variante = process.env.VARIANTE;
  let seen = 0;
  const t0 = Date.now();
  page.on('requestfailed', (r) => console.log('PROBE requestfailed', Date.now() - t0, r.method(), r.url().slice(-60), r.failure()?.errorText));
  let answer = (): void => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(
    creates,
    async (route) => {
      // Hold back the answer, not the request: continuing a held request crashes the network process of WebKit
      // in Playwright in about 1 of 40 runs. Then every open request fails and localStorage reads as empty (#105).
      if (variante === 'C' && seen++ > 0) return route.fallback();
      if (variante === 'A') {
        await held;
        await route.continue();
        return;
      }
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    },
    variante === 'C' ? {} : { times: 1 },
  );
  await input.pressSequentially('Measure the room');
  await input.press('Enter');
  await input.pressSequentially('Paint the floor');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  answer();
  const rows = main.locator('.project-task-list .task-row-link');
  await expect(rows).toHaveText([/Measure the room/, /Paint the floor/]);

  let aborted = 0;
  if (variante === 'C') await page.route(creates, (route) => (aborted++ ? route.fallback() : route.abort()));
  else await page.route(creates, (route) => route.abort(), { times: 1 });
  await input.fill('Order tools');
  await input.press('Enter');
  await expect(main.getByRole('alert')).toHaveText(en.toast.notSaved);
  await rows.first().click();
  await expect(input).toHaveCount(0);
  await main.getByRole('link', { name: 'Workshop', exact: true }).click();
  await expect(input).toHaveValue('Order tools');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(rows).toHaveCount(3);
});

test('Project steps, independent Done retry and Reopen beyond seven days', async ({
  page,
}, info) => {
  const tasks = pb.collection('tasks');
  const owner = pb.authStore.record?.id;
  async function add(title: string, fields = {}) {
    return (
      await tasks.create({
        owner,
        project,
        title,
        status: 'open',
        availability: 'available',
        ...fields,
      })
    ).id;
  }
  const last = await add('Install shelves');
  const middle = await add('Choose shelves');
  const first = await add('Measure the room');
  await pb.collection('blockers').create({ owner, task: last, blocker: middle });
  await pb.collection('blockers').create({ owner, task: middle, blocker: first });
  await add('Order tools', { availability: 'snoozed', snooze_date: 'tomorrow' });
  await add('Confirm delivery', { availability: 'waiting' });
  await tasks.update(await add('Sketch layout'), { status: 'done' });
  await tasks.update(await add('Clear the room'), { status: 'done' });
  const removed = await add('Discarded plan');
  await tasks.update(removed, { status: 'done' });
  await tasks.update(removed, { deleted_at: new Date().toISOString() });
  await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400000));
  await page.route(
    (url) =>
      url.pathname.endsWith('/tasks/records') &&
      url.searchParams.get('filter')?.startsWith('status = "done"') === true,
    (route) => route.fulfill({ status: 400, json: {} }),
    { times: 1 },
  );
  const main = await openProject(page, 5);
  const rows = main.locator('.project-task-list .task-row-link');
  await expect(rows).toHaveText([
    /Measure the room/,
    /Choose shelves.*Blocked by Measure the room/,
    /Install shelves.*Blocked by Choose shelves/,
    /Confirm delivery.*Waiting/,
    /Order tools.*Snoozed/,
  ]);
  const done = main.getByRole('region', { name: 'Done' });
  const toggle = done.getByRole('button', { name: /^Done/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await done.getByRole('button', { name: en.inbox.retry }).click();
  await expect(toggle).toHaveAccessibleName('Done 2');
  await expect(done.getByRole('link')).toHaveText([/Clear the room/, /Sketch layout/]);
  await page.screenshot({ path: shots + '/' + info.project.name + '-56-project.png' });
  await done.getByText('Sketch layout').click();
  await main.getByRole('button', { name: en.task.reopen, exact: true }).click();
  await expect(main.getByRole('button', { name: en.task.complete, exact: true })).toBeVisible();
  await main.getByRole('link', { name: 'Workshop', exact: true }).click();
  await expect(rows).toHaveCount(6);
  await expect(toggle).toHaveAccessibleName('Done 1');
});
