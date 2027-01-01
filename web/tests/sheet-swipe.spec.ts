/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { visit } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

// Playwright supports pointer drags across browsers, including phone-sized Firefox.
async function pull(page: Page, sheet: Locator, fraction: number) {
  await expect(sheet).toBeVisible();
  await atRest(page);
  const { x, y, width, height } = (await sheet.boundingBox())!;
  const start = y + height * 0.1;
  await page.mouse.move(x + width / 2, start);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, start + height * fraction, { steps: 12 });
  await expect
    .poll(async () => (await sheet.boundingBox())?.y)
    .toBeGreaterThan(y + (height * fraction) / 2);
  // A fast flick dismisses even below half height. Pause before releasing the short pull.
  if (fraction < 0.5) await page.waitForTimeout(100);
  await page.mouse.up();
  return y;
}

/**
 * A finger on `start`, pulled down by `distance`. Playwright has no touch drag for WebKit and Firefox, so the page
 * gets the events itself. The browser does not scroll by them: a test scrolls the list beforehand.
 */
async function finger(start: Locator, distance: number): Promise<void> {
  await start.evaluate(async (element, distance) => {
    const box = element.getBoundingClientRect();
    const clientX = box.x + box.width / 2;
    const from = box.y + Math.min(box.height / 2, 20);
    const send = (type: string, clientY: number) => {
      const touch = { identifier: 1, target: element, clientX, clientY };
      const touches = type === 'touchend' ? [] : [touch];
      const event = new Event(type, { bubbles: true, cancelable: true });
      element.dispatchEvent(Object.assign(event, { touches, changedTouches: [touch] }));
      return new Promise(requestAnimationFrame);
    };
    await send('touchstart', from);
    for (let step = 1; step <= 8; step += 1) {
      await send('touchmove', from + (distance * step) / 8);
    }
    await send('touchend', from + distance);
  }, distance);
}

const title = 'Umzug planen';
let pb: PocketBase;
let cleanUp: (() => Promise<unknown>)[] = [];

const create = async (collection: string, fields: Record<string, unknown>): Promise<string> => {
  const { id } = await pb
    .collection(collection)
    .create({ owner: pb.authStore.record?.id, ...fields });
  cleanUp.unshift(() =>
    collection === 'tasks'
      ? pb.collection('tasks').update(id, { project: '', deleted_at: new Date().toISOString() })
      : pb.collection(collection).delete(id),
  );
  return id;
};
const createTask = (fields: Record<string, unknown>) =>
  create('tasks', { status: 'open', availability: 'available', ...fields });

test.beforeEach(async ({ baseURL }, info) => {
  test.skip(!info.project.name.includes('phone'), 'Sheets nur am Handy');
  cleanUp = [];
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
});
test.afterEach(async () => {
  for (const undo of cleanUp) await undo();
});

test('Move: Der Finger scrollt zuerst die Liste, erst ganz oben zieht er das Sheet', async ({
  page,
}) => {
  for (let number = 1; number <= 15; number += 1) {
    await create('projects', { name: `Raum ${number}`, area: 'personal' });
  }
  const id = await createTask({ title });
  await signIn(page, email, password);
  await visit(page, `/tasks/${id}`);
  await page.setViewportSize({ width: 390, height: 500 });
  await page.getByRole('button', { name: en.move.title, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: en.move.title, exact: true });
  const entry = sheet.getByRole('button', { name: 'Raum 15', exact: true });
  await atRest(page);
  await entry.scrollIntoViewIfNeeded();
  expect(await sheet.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  await finger(entry, 200);
  await atRest(page);
  await expect(sheet).toBeVisible();

  await sheet.evaluate((element) => element.scrollTo(0, 0));
  await finger(sheet.getByRole('heading', { name: en.move.title }), 300);
  await expect(sheet).toHaveCount(0);
});

test('Context: Wegwischen auf einer Unterseite schließt das ganze Sheet, Esc führt zurück', async ({
  page,
}) => {
  const id = await createTask({ title });
  await signIn(page, email, password);
  await visit(page, `/tasks/${id}`);
  await page.getByRole('button', { name: en.inspector.title, exact: true }).click();
  const context = page.getByRole('dialog', { name: en.inspector.title, exact: true });
  const due = page.getByRole('dialog', { name: en.dueDate.field, exact: true });
  await context.getByRole('button', { name: en.details.title, exact: true }).click();
  const openDue = context.getByRole('button', { name: en.dueDate.field, exact: true });
  await openDue.click();
  await expect(due).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(context).toBeVisible();
  await openDue.click();
  await atRest(page);
  await finger(due.getByRole('heading', { name: en.dueDate.field }), 400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Blocked by: Solange das Entfernen speichert, bleibt das Sheet stehen', async ({ page }) => {
  const project = await create('projects', { name: 'Umzug', area: 'personal' });
  const id = await createTask({ title, project });
  const blocker = await createTask({ title: 'Kisten kaufen', project });
  await create('blockers', { task: id, blocker });
  let fail: () => void = () => undefined;
  await page.route('**/api/collections/blockers/records/*', async (route) => {
    await new Promise<void>((resolve) => (fail = resolve));
    await route.abort();
  });
  await signIn(page, email, password);
  await visit(page, `/tasks/${id}`);
  const open = page.getByRole('button', { name: en.inspector.title, exact: true });
  const sheet = page.getByRole('dialog', { name: en.inspector.title, exact: true });
  const heading = sheet.getByRole('heading', { name: en.inspector.title });
  const remove = sheet.getByRole('button', { name: en.blockers.remove('Kisten kaufen') });
  const removeFails = async (meanwhile: () => Promise<void>) => {
    const sent = page.waitForRequest((request) => request.method() === 'DELETE');
    await remove.click();
    await sent;
    await meanwhile();
    fail();
  };

  await open.click();
  await sheet.getByRole('button', { name: en.details.title, exact: true }).click();
  await atRest(page);
  await removeFails(async () => {
    await finger(heading, 400);
    await atRest(page);
    await expect(sheet).toBeVisible();
  });
  await expect(sheet.getByRole('alert')).toHaveText(en.blockers.removeFailed);

  // Closing by Esc is possible all the same. Then the message has to come up outside.
  await removeFails(async () => {
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
  await expect(page.getByRole('status')).toContainText(en.toast.notSaved);
});

test('New project: Ziehen an der Symbolliste bewegt das Sheet nicht', async ({ page }) => {
  await signIn(page, email, password);
  await visit(page, '/projects');
  await page.getByRole('button', { name: en.projects.create }).first().click();
  const sheet = page.getByRole('dialog', { name: en.projects.create });
  const name = sheet.getByLabel(en.projects.name, { exact: true });
  await name.fill('Renovierung');
  await atRest(page);
  await finger(sheet.locator('.symbol-results button').first(), 300);
  await atRest(page);
  await expect(name).toHaveValue('Renovierung');
  await finger(sheet.getByRole('heading', { name: en.projects.create }), 600);
  await expect(sheet).toHaveCount(0);
});

test('New task: kurzes Ziehen federt zurück, Wegwischen behält den Titel, Cancel verwirft ihn', async ({
  page,
}) => {
  await signIn(page, email, password);
  const open = page.getByRole('button', { name: en.capture.open });
  const sheet = page.getByRole('dialog', { name: en.capture.title });
  const field = sheet.getByLabel(en.capture.field);
  await open.click();
  await field.fill('Angebot prüfen');
  const top = await pull(page, sheet, 0.12);
  await expect.poll(async () => (await sheet.boundingBox())?.y).toBeCloseTo(top, 0);
  await pull(page, sheet, 0.75);
  await expect(sheet).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await expect(field).toHaveValue('Angebot prüfen');
  await sheet.getByRole('button', { name: en.capture.cancel }).click();
  await open.click();
  await expect(field).toHaveValue('');
});
