/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase, { type RecordModel } from 'pocketbase';

import { en } from '../src/i18n/en';
import { visit } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const copy = en.checklist;

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

let pb: PocketBase;
let task: RecordModel;

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  task = await newTask('Plan the summer move');
});

test.afterEach(async () => {
  await pb.collection('tasks').update(task.id, { deleted_at: new Date().toISOString() });
});

function newTask(title: string): Promise<RecordModel> {
  return pb.collection('tasks').create({
    owner: pb.authStore.record?.id,
    title,
    status: 'open',
    availability: 'available',
  });
}

function newItem(title: string, fields: { done?: boolean } = {}): Promise<RecordModel> {
  return pb
    .collection('checklist_items')
    .create({ owner: pb.authStore.record?.id, task: task.id, title, ...fields });
}

/** Der gespeicherte Stand: Texte in ihrer Reihenfolge, abgehakte mit „✓“. */
async function stored(): Promise<string[]> {
  const items = await pb.collection('checklist_items').getFullList({
    filter: pb.filter('task = {:id}', { id: task.id }),
    sort: 'position,created,id',
  });
  return items.map(({ title, done }) => `${done ? '✓ ' : ''}${title as string}`);
}

const isPhone = (name: string): boolean => name.includes('phone');
const section = (page: Page): Locator => page.getByRole('region', { name: copy.title });
const rows = (page: Page): Locator =>
  section(page).getByRole('list', { name: copy.title }).getByRole('listitem');
const addField = (page: Page): Locator =>
  section(page).getByRole('textbox', { name: copy.addItem, exact: true });
const box = (page: Page, title: string): Locator =>
  section(page).getByRole('checkbox', { name: title, exact: true });
/** Status in der sichtbaren Leiste: Inspector am PC, Action bar am Handy. */
const status = (page: Page): Locator => page.locator('.task-status .status-pill:visible');
const row = (page: Page): Locator =>
  page.locator('.sidebar .task-row').filter({ hasText: task.title as string });

async function openTask(page: Page): Promise<void> {
  await row(page).getByRole('link').click();
  await expect(status(page)).toBeVisible();
}

/** Am Handy ist die Liste ein eigener Bildschirm. */
async function expectInRow(page: Page, phone: boolean, text: string | RegExp): Promise<void> {
  if (phone) await page.getByRole('link', { name: en.task.back }).click();
  await expect(row(page).locator('.progress-bar')).toHaveAccessibleName(text);
  if (phone) await openTask(page);
}

test('Checklist: anlegen, abhaken, umbenennen; In progress und Zähler', async ({ page }, info) => {
  const phone = isPhone(info.project.name);
  await signIn(page, email, password);
  await openTask(page);

  // Opened and left empty, the Checklist disappears again.
  const add = page.getByRole('button', { name: copy.add });
  await expect(status(page)).toHaveText(en.task.open);
  await add.click();
  await expect(addField(page)).toBeFocused();
  await addField(page).press('Tab');
  await expect(section(page)).toHaveCount(0);
  await expect(add).toBeVisible();

  // Enter adds and keeps the field open, even without waiting for the answer.
  await add.click();
  for (const title of ['Book the van', 'Order boxes', 'Change the address']) {
    await addField(page).pressSequentially(title);
    await addField(page).press('Enter');
  }
  await expect(addField(page)).toBeFocused();
  await expect(addField(page)).toHaveValue('');
  await expect(rows(page)).toHaveCount(3);
  await expect(section(page).locator('.checklist-count')).toHaveText('0 of 3');
  await expect.poll(stored).toEqual(['Book the van', 'Order boxes', 'Change the address']);
  await expect(status(page)).toHaveText(en.task.open);
  await expectInRow(page, phone, '0 of 3');

  await box(page, 'Book the van').click();
  await expect(box(page, 'Book the van')).toBeChecked();
  await expect(status(page)).toHaveText(en.task.inProgress);
  await expectInRow(page, phone, '1 of 3');
  await expect(section(page).locator('.progress-bar > span')).toHaveCount(3);
  await expect(section(page).locator('.progress-bar [data-done]')).toHaveCount(1);

  await section(page)
    .getByRole('button', { name: copy.rename('Order boxes') })
    .click();
  const editor = section(page).getByRole('textbox', { name: copy.rename('Order boxes') });
  await editor.fill('Order twenty boxes');
  await editor.press('Enter');
  await expect(box(page, 'Order twenty boxes')).toBeVisible();
  await expect.poll(stored).toEqual(['✓ Book the van', 'Order twenty boxes', 'Change the address']);

  if (phone) {
    const controls = rows(page).first().getByRole('button').or(box(page, 'Book the van'));
    for (const control of [...(await controls.all()), addField(page)]) {
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('button', { name: /^Reorder/ })).toHaveCount(0);
  }
  // The pointer rests elsewhere, so the picture shows the calm state.
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.screenshot({ path: `${shots}/${info.project.name}-31-checklist.png` });
  if (phone) {
    await page.getByRole('link', { name: en.task.back }).click();
    await page.screenshot({ path: `${shots}/${info.project.name}-31-inbox.png` });
    await openTask(page);
  }

  // Taking the check back is the way to undo it.
  await box(page, 'Book the van').click();
  await expect(status(page)).toHaveText(en.task.open);
  await expect.poll(stored).toEqual(['Book the van', 'Order twenty boxes', 'Change the address']);

  // With every item checked the Task stays open.
  for (const checkbox of await section(page).getByRole('checkbox').all()) await checkbox.click();
  await expect(section(page).locator('.checklist-count')).toHaveText('3 of 3');
  await expect(status(page)).toHaveText(en.task.inProgress);
  await expect
    .poll(stored)
    .toEqual(['✓ Book the van', '✓ Order twenty boxes', '✓ Change the address']);
  expect((await pb.collection('tasks').getOne(task.id)).status).toBe('open');
});

test('Checklist: Undo stellt B zwischen A und C wieder her', async ({ page }, info) => {
  await newItem('A');
  await newItem('B', { done: true });
  await signIn(page, email, password);
  await openTask(page);

  await rows(page).filter({ hasText: 'B' }).hover();
  await section(page)
    .getByRole('button', { name: copy.delete('B') })
    .click();
  await expect(rows(page)).toHaveCount(1);
  const toast = page.getByRole('status').filter({ hasText: en.toast.checklistItemDeleted });
  await expect(toast).toBeVisible();
  await addField(page).fill('C');
  await addField(page).press('Enter');
  await expect(rows(page)).toHaveCount(2);
  await page.screenshot({ path: `${shots}/${info.project.name}-31-undo.png` });
  await toast.getByRole('button', { name: en.toast.undo }).click();

  await expect(rows(page)).toHaveText(['A', 'B', 'C']);
  await expect(box(page, 'B')).toBeChecked();
  await page.reload();
  await expect(rows(page)).toHaveText(['A', 'B', 'C']);
  await expect(box(page, 'B')).toBeChecked();
  expect(await stored()).toEqual(['A', '✓ B', 'C']);

  // Without its last item the Checklist is gone.
  for (const title of ['A', 'B', 'C']) {
    await rows(page).filter({ hasText: title }).hover();
    await section(page)
      .getByRole('button', { name: copy.delete(title) })
      .click();
    await expect(box(page, title)).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: copy.add })).toBeVisible();
});

test('Checklist: am PC umsortieren', async ({ page }, info) => {
  test.skip(isPhone(info.project.name), 'Umsortieren gibt es nur am PC (Spec M3)');
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const title of ['A', 'B', 'C']) await newItem(title);
  await signIn(page, email, password);
  await openTask(page);
  await expect(rows(page)).toHaveText(['A', 'B', 'C']);

  const grip = (title: string) => section(page).getByRole('button', { name: copy.reorder(title) });
  const center = async (locator: Locator) => {
    const bounds = (await locator.boundingBox())!;
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  };
  async function drag(title: string, to: { x: number; y: number }): Promise<void> {
    await rows(page).filter({ hasText: title }).hover();
    const from = await center(grip(title));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
  }

  // A slow save must not pin the dropped row over a subsequent keyboard move.
  let release!: () => void;
  const saving = new Promise<void>((resolve) => {
    release = resolve;
  });
  const records = /\/api\/collections\/checklist_items\/records\//;
  await page.route(records, async (route) => {
    if (route.request().method() === 'PATCH') await saving;
    await route.continue();
  });
  const first = await center(rows(page).first());
  await drag('C', { x: first.x, y: first.y - 8 });
  await expect(rows(page)).toHaveText(['C', 'A', 'B']);
  await expect(rows(page).first()).toHaveCSS('border-top-style', 'dashed', { pseudo: 'before' });
  await page.screenshot({ path: `${shots}/${info.project.name}-31-reorder.png` });
  await page.mouse.up();
  try {
    await grip('C').press('ArrowDown');
    await expect(rows(page)).toHaveText(['A', 'C', 'B']);
    await grip('C').press('ArrowUp');
    await expect(rows(page)).toHaveText(['C', 'A', 'B']);
  } finally {
    release();
  }
  await expect.poll(stored).toEqual(['C', 'A', 'B']);

  // Escape puts the item back.
  const last = await center(rows(page).last());
  await drag('C', { x: last.x, y: last.y + 8 });
  await expect(rows(page)).toHaveText(['A', 'B', 'C']);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(rows(page)).toHaveText(['C', 'A', 'B']);

  await grip('C').focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows(page)).toHaveText(['A', 'C', 'B']);
  await expect(grip('C')).toBeFocused();
  await expect.poll(stored).toEqual(['A', 'C', 'B']);
  await page.reload();
  await expect(rows(page)).toHaveText(['A', 'C', 'B']);
});

test('Checklist: Fortschritt springt zur Checklist, Complete und Reopen ändern nichts', async ({
  page,
}, info) => {
  const phone = isPhone(info.project.name);
  await newItem('Book the van', { done: true });
  await newItem('Order boxes');
  await newItem('Change the address');
  // A long Note pushes the Checklist out of view.
  await pb.collection('tasks').update(task.id, { note: 'Line\n'.repeat(60) });
  await signIn(page, email, password);
  await openTask(page);

  const heading = section(page).getByRole('heading', { name: copy.title });
  await expect(heading).not.toBeInViewport();
  if (phone) {
    await page.getByRole('button', { name: en.inspector.title, exact: true }).click();
    const panel = page.getByRole('dialog', { name: en.inspector.title });
    const progress = panel.getByRole('button', { name: copy.show('1 of 3') });
    await expect(progress).toBeVisible();
    await page.screenshot({ path: `${shots}/${info.project.name}-31-context.png` });
    await progress.click();
    await expect(panel).toHaveCount(0);
    await expect(heading).toBeInViewport();
    await expect(heading).toBeFocused();
  } else {
    const inspector = page.getByRole('complementary', { name: en.inspector.title });
    await expect(inspector.getByText(copy.title, { exact: true })).toHaveCount(0);
    await expect(inspector.locator('.progress-bar')).toHaveCount(0);
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport();
    await expect(section(page).getByText('1 of 3', { exact: true })).toBeVisible();
    await expect(section(page).locator('.progress-bar')).toBeVisible();
    await expect(section(page).locator('.progress-bar > span')).toHaveCount(3);
    await expect(section(page).locator('.progress-bar [data-done]')).toHaveCount(1);
  }

  // Complete works with open items and without a question.
  await page
    .locator('.task-actions:visible')
    .getByRole('button', { name: en.task.complete })
    .click();
  await expect(page.getByRole('status').filter({ hasText: en.toast.completed })).toBeVisible();
  await visit(page, `/tasks/${task.id}`);
  await expect(status(page)).toHaveText(en.task.done);
  await expect(rows(page)).toHaveCount(3);
  await page.locator('.task-actions:visible').getByRole('button', { name: en.task.reopen }).click();
  await expect(status(page)).toHaveText(en.task.inProgress);
  await expectInRow(page, phone, '1 of 3');
  expect(await stored()).toEqual(['✓ Book the van', 'Order boxes', 'Change the address']);
});

test('Checklist: Zähler auch in Waiting, Search und Project view', async ({ page }) => {
  await newItem('Book the van', { done: true });
  await newItem('Order boxes');
  const project = await pb.collection('projects').create({
    owner: pb.authStore.record?.id,
    name: 'New flat',
    area: 'personal',
    color: 'teal',
  });
  await pb.collection('tasks').update(task.id, { project: project.id });
  await pb.collection('tasks').update(task.id, { availability: 'waiting' });
  await signIn(page, email, password);

  const group = page.getByRole('region', { name: en.move.waiting });
  await group.getByRole('button').first().click();
  await expect(row(page).locator('.progress-bar')).toHaveAccessibleName('1 of 2');
  await expect(row(page).locator('.progress-bar [data-done]')).toHaveCount(1);
  await page.getByRole('searchbox', { name: en.search.field }).fill('summer move');
  const results = page.getByRole('region', { name: en.search.results });
  await expect(results.getByRole('listitem').locator('.progress-bar')).toHaveAccessibleName(
    '1 of 2',
  );

  await visit(page, `/projects/${project.id}`);
  const listed = page.locator('.project-task-list .task-row');
  await expect(listed.locator('.progress-bar')).toHaveAccessibleName('1 of 2');
  // In progress replaces only Open; where the Task lies right now stays visible.
  await listed.getByRole('link').click();
  await expect(section(page).locator('.checklist-count')).toHaveText('1 of 2');
  await expect(status(page)).toHaveText(en.move.waiting);

  // Without a Board the list looks as before: the bar alone shows the checked item.
  await pb.collection('tasks').update(task.id, { availability: 'available' });
  await visit(page, `/projects/${project.id}`);
  await expect(listed.locator('.progress-bar [data-done]')).toHaveCount(1);
  await expect(listed.locator('.status-pill')).toHaveCount(0);
});

test('Checklist: Netzfehler kostet weder Text noch Haken', async ({ page, context }) => {
  await newItem('Book the van');
  await signIn(page, email, password);
  await openTask(page);
  await expect(rows(page)).toHaveCount(1);

  // The server saves the item, but the answer is lost: the text stays and is not added twice.
  const records = /\/api\/collections\/checklist_items\/records(?:[/?]|$)/;
  await page.route(records, async (route) => {
    if (route.request().method() === 'POST') expect((await route.fetch()).ok()).toBe(true);
    await route.abort('internetdisconnected');
  });
  await addField(page).fill('Order boxes');
  await addField(page).press('Enter');
  await expect(section(page).getByRole('alert')).toHaveText(en.toast.notSaved);
  await expect(addField(page)).toHaveValue('Order boxes');
  await page.unroute(records);
  await addField(page).press('Enter');
  await expect(addField(page)).toHaveValue('');
  await expect(rows(page)).toHaveText(['Book the van', 'Order boxes']);
  expect(await stored()).toEqual(['Book the van', 'Order boxes']);

  await context.setOffline(true);
  await box(page, 'Book the van').click();
  await expect(page.getByRole('status').filter({ hasText: en.toast.notSaved })).toBeVisible();
  await expect(box(page, 'Book the van')).not.toBeChecked();
  await section(page)
    .getByRole('button', { name: copy.rename('Order boxes') })
    .click();
  const editor = section(page).getByRole('textbox', { name: copy.rename('Order boxes') });
  await editor.fill('Order twenty boxes');
  await editor.press('Enter');
  await expect(section(page).getByRole('alert')).toHaveText(en.capture.notSaved);
  await expect(editor).toHaveValue('Order twenty boxes');
  await context.setOffline(false);
  await editor.press('Enter');
  await expect(box(page, 'Order twenty boxes')).toBeVisible();
  await expect.poll(stored).toEqual(['Book the van', 'Order twenty boxes']);
});
