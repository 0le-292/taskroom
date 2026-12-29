/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { visit } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

let pb: PocketBase;
let project: string;
let ids: string[];

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const owner = pb.authStore.record?.id;
  ({ id: project } = await pb
    .collection('projects')
    .create({ owner, name: 'Workshop', area: 'personal' }));
  ids = [];
});

test.afterEach(async () => {
  for (const id of ids) {
    await pb.collection('tasks').update(id, { project: '', deleted_at: new Date().toISOString() });
  }
  await pb.collection('projects').delete(project);
});

async function create(title: string): Promise<string> {
  const { id } = await pb.collection('tasks').create({
    owner: pb.authStore.record?.id,
    title,
    project,
    status: 'open',
    availability: 'available',
  });
  ids.push(id);
  return id;
}

async function block(task: string, blocker: string): Promise<void> {
  await pb.collection('blockers').create({ owner: pb.authStore.record?.id, task, blocker });
}

const inboxOn = (page: Page) => page.locator('.sidebar-section[aria-labelledby="inbox-heading"]');

test('Blocked in Inbox, Search and task status, Complete and Undo', async ({ page }, info) => {
  const tasks = pb.collection('tasks');
  const phone = info.project.name.includes('phone');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const shot = (name: string) =>
    page.screenshot({ path: shots + '/' + info.project.name + '-55-' + name + '.png' });
  const first = await create('Measure the room');
  const middle = await create('Choose shelves');
  const last = await create('Install shelves');
  const paint = await create('Paint the floor');
  const waiting = await create('Confirm delivery');
  await tasks.update(waiting, { availability: 'waiting' });
  await block(waiting, paint);
  await tasks.update(last, { due_date: 'today' });
  await tasks.update(middle, { today_mark: 'today' });
  await block(middle, first);
  await block(last, middle);
  await block(last, paint);

  const inbox = inboxOn(page);
  const group = page.getByRole('region', { name: 'Blocked', exact: true });
  const toggle = button('Blocked 2');
  const path = '**/api/collections/blockers/records*';
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(path, async (route) => {
    await pending;
    await route.fulfill({ status: 400, json: {} });
  });
  await page.clock.install();
  await signIn(page, email, password);
  // The Workset has arrived, while the blocker request is still pending.
  await expect(button('Waiting 1')).toBeVisible();
  await expect(inbox.getByText(en.inbox.loading)).toBeVisible();
  await expect(inbox.getByText('Choose shelves')).toHaveCount(0);
  release();
  await expect(inbox.getByText(en.blockers.loadFailed)).toBeVisible();
  await expect(inbox.getByText('Choose shelves')).toBeVisible();
  await page.unroute(path);
  await button(en.inbox.retry).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(inbox.getByText('Choose shelves')).toHaveCount(0);
  await button(en.areaFilter.options.work).click();
  await expect(group).toHaveCount(0);
  await button(en.areaFilter.options.personal).click();
  await toggle.click();
  await expect(group.locator('.task-row-link')).toHaveText([
    /Choose shelves.*Blocked by Measure the room.*blocks 1 due today/,
    /Install shelves.*Blocked by Choose shelves.*\+1.*due today/,
  ]);
  await expect(group.locator('.today-mark, .back-to-inbox')).toHaveCount(0);
  await expect(inbox.getByText('blocks 1 due today')).toHaveCount(2);
  // The place of the star stays free, so the hints line up with those in the Inbox.
  const hintEnd = (row: Locator) =>
    row
      .getByText('blocks 1 due today')
      .evaluate((hint) => Math.round(hint.getBoundingClientRect().right));
  expect(await hintEnd(group)).toBe(await hintEnd(inbox.getByRole('listitem').first()));
  await expect(page.locator('.sidebar-groups .task-group-toggle').first()).toHaveAccessibleName(
    'Blocked 2',
  );
  await page.mouse.move(0, 0);
  await shot('inbox');
  await page.getByLabel(en.search.field).fill('Choose shelves');
  const results = page.getByRole('region', { name: en.search.results });
  await expect(results.locator('.status-pill')).toHaveText('Blocked');
  await results.getByText('Choose shelves').click();
  await expect(page.locator('.task-status:visible .status-pill')).toHaveText('Blocked');
  await expect(page.locator('.task-status .today-mark')).toHaveCount(0);
  await expect(button(en.checklist.add)).toBeVisible();
  await shot('status');
  if (phone) await page.getByRole('link', { name: en.task.back, exact: true }).click();
  await button(en.search.clear).click();
  await button(en.task.completeTask('Measure the room')).click();
  await expect(inbox.locator('.task-row-link').first()).toContainText('Choose shelves');
  await expect(button(en.task.todayForTask('Choose shelves'))).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await button(en.toast.undo).click();
  await expect(group.getByText('Choose shelves', { exact: true })).toBeVisible();
  await expect(inbox.getByText('Choose shelves')).toHaveCount(0);

  await page.clock.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
  await page.clock.fastForward(60_000);
  await expect(inbox.getByText('blocks 1 overdue')).toHaveCount(2);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(group.getByText('overdue', { exact: true })).toBeVisible();
  await button('Waiting 1').click();
  const waitingGroup = page.getByRole('region', { name: en.move.waiting, exact: true });
  await waitingGroup.getByRole('button', { name: en.move.backToInbox }).click();
  await expect(button('Blocked 3')).toBeVisible();
  await expect(waitingGroup).toHaveCount(0);
});

test('Freed by Delete and by removing the link, blocked again by Undo, Restore and Reopen', async ({
  page,
}, info) => {
  const phone = info.project.name.includes('phone');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const blocker = await create('Measure the room');
  const held = await create('Choose shelves');
  await create('Paint the floor');
  await block(held, blocker);
  await pb.collection('checklist_items').create({
    owner: pb.authStore.record?.id,
    task: held,
    title: 'Compare prices',
    done: true,
  });
  const inbox = inboxOn(page);
  const pill = page.locator('.task-status:visible .status-pill');
  const expectBlocked = async () => {
    await expect(button('Blocked 1')).toBeVisible();
    await expect(inbox.getByText('Choose shelves')).toHaveCount(0);
  };
  const expectFreed = async () => {
    await expect(inbox.locator('.task-row-link').first()).toContainText('Choose shelves');
    await expect(button('Blocked 1')).toHaveCount(0);
  };
  const deleteBlocker = async () => {
    await inbox.getByText('Measure the room').click();
    await button(en.task.more).click();
    await page
      .getByRole(phone ? 'button' : 'menuitem', { name: en.task.delete, exact: true })
      .click();
  };

  await signIn(page, email, password);
  await expectBlocked();
  await deleteBlocker();
  await expectFreed();
  await button(en.toast.undo).click();
  await expect(inbox.getByText('Choose shelves')).toHaveCount(0);

  await visit(page, '/');
  await deleteBlocker();
  await expectFreed();
  await visit(page, '/trash');
  const trashed = page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ hasText: 'Measure the room' });
  // Earlier runs leave tasks with the same title behind; the latest is on top.
  await trashed.first().getByRole('button', { name: en.trash.restore }).click();
  await expect
    .poll(
      async () => (await pb.collection('tasks').getOne<{ deleted_at: string }>(blocker)).deleted_at,
    )
    .toBe('');
  await visit(page, '/');
  await expectBlocked();

  await button(en.task.completeTask('Measure the room')).click();
  await expectFreed();
  await visit(page, `/tasks/${blocker}`);
  await button(en.task.reopen).click();
  await expect(button(en.task.complete)).toBeVisible();
  await visit(page, '/');
  await expectBlocked();

  // Blocked replaces In progress, until the last link is gone.
  await visit(page, `/tasks/${held}`);
  await expect(pill).toHaveText(en.blockers.blocked);
  if (phone) await button(en.inspector.title).click();
  await button(en.details.title).click();
  await atRest(page);
  const remove = button(en.blockers.remove('Measure the room'));
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(inbox.locator('.task-row-link').first()).toContainText('Choose shelves');
  if (phone) await page.keyboard.press('Escape');
  await expect(pill).toHaveText(en.task.inProgress);
});
