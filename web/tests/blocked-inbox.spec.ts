import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Blocked in Inbox, Search and task status, Complete and Undo', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const {
    record: { id: owner },
  } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const pairs = pb.collection('blockers');
  const project = await projects.create({ owner, name: 'Workshop', area: 'personal' });
  const ids: string[] = [];
  async function create(title: string) {
    const { id } = await tasks.create({
      owner,
      title,
      project: project.id,
      status: 'open',
      availability: 'available',
    });
    ids.push(id);
    return id;
  }
  const phone = info.project.name.includes('phone');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const shot = (name: string) =>
    page.screenshot({ path: shots + '/' + info.project.name + '-55-' + name + '.png' });
  try {
    const first = await create('Measure the room');
    const middle = await create('Choose shelves');
    const last = await create('Install shelves');
    const paint = await create('Paint the floor');
    const waiting = await create('Confirm delivery');
    await tasks.update(waiting, { availability: 'waiting' });
    await pairs.create({ owner, task: waiting, blocker: paint });
    await tasks.update(last, { due_date: 'today' });
    await tasks.update(middle, { today_mark: 'today' });
    await pairs.create({ owner, task: middle, blocker: first });
    await pairs.create({ owner, task: last, blocker: middle });
    await pairs.create({ owner, task: last, blocker: paint });

    const inbox = page.locator('.sidebar-section[aria-labelledby="inbox-heading"]');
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
  } finally {
    for (const id of ids)
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    await projects.delete(project.id);
  }
});
