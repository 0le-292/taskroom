/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { visit } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const blockersPath = '**/api/collections/blockers/records*';
const taskPath = '**/api/collections/tasks/records/*';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

/** Blocker und Move, wenn das Netz fehlt, der Server ablehnt oder ein anderes Gerät schneller war. */

let pb: PocketBase;
let project: string;
let ids: string[];
let phone: boolean;

test.beforeEach(async ({ baseURL }, info) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const owner = pb.authStore.record?.id;
  ({ id: project } = await pb
    .collection('projects')
    .create({ owner, name: 'Workshop', area: 'personal' }));
  ids = [];
  phone = info.project.name.includes('phone');
});

test.afterEach(async () => {
  for (const id of ids) {
    await pb.collection('tasks').update(id, { project: '', deleted_at: new Date().toISOString() });
  }
  await pb.collection('projects').delete(project);
});

async function create(title: string, inProject = project): Promise<string> {
  const { id } = await pb.collection('tasks').create({
    owner: pb.authStore.record?.id,
    title,
    project: inProject,
    status: 'open',
    availability: 'available',
  });
  ids.push(id);
  return id;
}

async function block(task: string, blocker: string): Promise<void> {
  await pb.collection('blockers').create({ owner: pb.authStore.record?.id, task, blocker });
}

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

async function openTask(page: Page, id: string): Promise<void> {
  await signIn(page, email, password);
  await visit(page, `/tasks/${id}`);
  await expect(button(page, en.move.title)).toBeVisible();
}

async function openMove(page: Page): Promise<Locator> {
  await button(page, en.move.title).click();
  return page.getByRole(phone ? 'dialog' : 'region', { name: en.move.title, exact: true });
}

async function openDetails(page: Page): Promise<void> {
  if (phone) await button(page, en.inspector.title).click();
  await button(page, en.details.title).click();
  await atRest(page);
}

async function openPicker(page: Page): Promise<Locator> {
  await button(page, en.blockers.add).click();
  const picker = page.getByRole(phone ? 'dialog' : 'region', { name: en.blockers.by, exact: true });
  await expect(picker).toBeVisible();
  return picker;
}

test('Move meldet sich ohne Antwort und ohne Netz und bleibt bedienbar', async ({
  page,
  context,
}) => {
  const id = await create('Measure the room');
  await openTask(page, id);
  // Neither answered nor aborted.
  await page.route(blockersPath, () => undefined);
  const move = await openMove(page);
  await button(move, en.move.unassigned).click();
  await expect(move.getByRole('alert')).toHaveText(en.toast.notSaved, { timeout: 20_000 });
  await expect(button(move, en.inbox.retry)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(move).toHaveCount(0);
  await page.unroute(blockersPath);

  await context.setOffline(true);
  await openMove(page);
  await button(move, en.move.unassigned).click();
  await expect(move.getByRole('alert')).toHaveText(en.toast.notSaved, { timeout: 20_000 });
  expect((await pb.collection('tasks').getOne(id)).project).toBe(project);
  await context.setOffline(false);
  await button(move, en.inbox.retry).click();
  await expect(move).toHaveCount(0);
  expect((await pb.collection('tasks').getOne(id)).project).toBe('');
});

test('Move warnt auch, wenn ein anderes Gerät die Verbindung angelegt hat', async ({ page }) => {
  const id = await create('Choose shelves', '');
  const blocker = await create('Measure the room');
  await openTask(page, id);
  await pb.collection('tasks').update(id, { project });
  await block(id, blocker);
  const move = await openMove(page);
  await button(move, en.move.areaOnly(en.areaFilter.options.work)).click();
  await expect(move.getByText(en.move.removes(1))).toBeVisible();
  await button(move, en.move.cancel).click();
  expect((await pb.collection('tasks').getOne(id)).project).toBe(project);
});

test('Ändert sich die Anzahl während des Hinweises, fragt Move noch einmal', async ({ page }) => {
  const id = await create('Choose shelves');
  await block(id, await create('Measure the room'));
  const second = await create('Paint the floor');
  await openTask(page, id);
  const move = await openMove(page);
  await button(move, en.move.unassigned).click();
  await expect(move.getByText(en.move.removes(1))).toBeVisible();
  await block(id, second);
  await button(move, en.move.title).click();
  await expect(move.getByText(en.move.removes(2))).toBeVisible();
  await expect(button(move, en.move.cancel)).toBeFocused();
  expect((await pb.collection('tasks').getOne(id)).project).toBe(project);
  await button(move, en.move.title).click();
  await expect(move).toHaveCount(0);
  expect((await pb.collection('tasks').getOne(id)).project).toBe('');
});

test('Hinweis vor dem Umzug: Der Fokus bleibt in der Auswahl', async ({ page }) => {
  const id = await create('Choose shelves');
  await block(id, await create('Measure the room'));
  await openTask(page, id);
  const move = await openMove(page);
  const target = button(move, en.move.unassigned);
  await target.click();
  await expect(button(move, en.move.cancel)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(target).toBeFocused();

  await target.click();
  await page.route(taskPath, (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 503, json: {} })
      : route.fallback(),
  );
  await button(move, en.move.title).click();
  await expect(move.getByRole('alert')).toHaveText(en.toast.notSaved);
  await expect(button(move, en.move.title)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(move).toHaveCount(0);
});

test('Eine abgelehnte Wahl ist auch am Ende einer langen Liste zu sehen', async ({ page }) => {
  const id = await create('Set up the workbench');
  for (let step = 1; step <= 24; step++) await create(`Step ${step}`);
  await openTask(page, id);
  await openDetails(page);
  const picker = await openPicker(page);
  await page.route(blockersPath, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 400, json: {} })
      : route.fallback(),
  );
  await button(picker, 'Step 24').click();
  await expect(picker.getByRole('alert')).toHaveText(en.blockers.addFailed);
  await expect(picker.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await expect(picker.getByLabel(en.search.field)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
});

test('Kam die Wahl trotz verlorener Antwort an, bleibt keine Fehlermeldung stehen', async ({
  page,
}) => {
  const id = await create('Choose shelves');
  await create('Measure the room');
  await openTask(page, id);
  await openDetails(page);
  const picker = await openPicker(page);
  await page.route(blockersPath, async (route) => {
    // The server saves the pair, but its answer never arrives.
    if (route.request().method() === 'POST') await route.fetch();
    else await route.fallback();
  });
  await button(picker, 'Measure the room').click();
  await expect(button(picker, 'Measure the room')).toHaveCount(0, { timeout: 20_000 });
  await expect(picker.getByRole('alert')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(page.getByRole('list', { name: en.blockers.by })).toContainText('Measure the room');
});

test('Nach dem Entfernen eines Blockers bleibt der Fokus in den Details', async ({ page }) => {
  const id = await create('Choose shelves');
  const done = await create('Plan the layout');
  await pb.collection('tasks').update(done, { status: 'done' });
  await block(id, done);
  await block(id, await create('Measure the room'));
  await block(await create('Install shelves'), id);
  await openTask(page, id);
  await openDetails(page);
  const blockers = page.getByRole('list', { name: en.blockers.by });
  await expect(blockers.getByRole('listitem')).toHaveCount(2);
  await expect(
    blockers.getByRole('link', { name: en.blockers.done('Plan the layout') }),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: en.blockers.blocks })).toHaveText('Install shelves');

  await button(page, en.blockers.remove('Measure the room')).focus();
  await page.keyboard.press('Enter');
  await expect(blockers.getByRole('listitem')).toHaveCount(1);
  await expect(button(page, en.blockers.add)).toBeFocused();
  if (phone) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});
