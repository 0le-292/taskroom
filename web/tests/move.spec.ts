/// <reference lib="dom" />

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Move: Zuordnung, Waiting und Snooze mit Undo', async ({ page, baseURL }, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const projects = pb.collection('projects');
  const project = await projects.create({ owner: user.id, name: 'Website relaunch', area: 'work' });
  const taskIds: string[] = [];
  const isPhone = info.project.name.includes('phone');
  const title = 'Review proposal';
  const nextTitle = 'Call back';

  async function createTask(taskTitle: string): Promise<string> {
    const record = await tasks.create({
      owner: user.id,
      title: taskTitle,
      status: 'open',
      availability: 'available',
    });
    taskIds.push(record.id);
    return record.id;
  }

  try {
    const next = await createTask(nextTitle);
    const id = await createTask(title);
    const marked = await tasks.update(id, { today_mark: 'today' });
    const task = () => tasks.getOne(id);
    await signIn(page, email, password);

    const inbox = page.locator('#inbox-heading + ul');
    const inboxLink = inbox.getByRole('link', { name: new RegExp(title) });
    const move = page.getByRole('button', { name: en.move.title, exact: true });
    const dialog = page.getByRole('dialog', { name: en.move.title });
    const assignment = dialog.getByLabel(en.move.assignment);
    const toast = page.getByRole('status');
    const undo = toast.getByRole('button', { name: en.toast.undo });

    async function openFromInbox(): Promise<void> {
      if (isPhone && !page.url().endsWith('/')) {
        await page.getByRole('link', { name: en.task.back }).click();
      }
      await inboxLink.click();
      await move.click();
    }

    async function afterInboxExit(): Promise<void> {
      await expect(page).toHaveURL(isPhone ? '/' : `/tasks/${next}`);
      await expect(inboxLink).toHaveCount(0);
    }

    await openFromInbox();
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-10-move.png` });
    await expect(
      assignment.locator('optgroup').filter({ has: page.locator(`option[value="${project.id}"]`) }),
    ).toHaveAttribute('label', en.areaFilter.options.work);
    await assignment.selectOption(project.id);
    await expect(dialog).toHaveCount(0);
    expect(await task()).toMatchObject({
      area: 'work',
      project: project.id,
      availability: 'available',
    });
    if (!isPhone) await expect(inboxLink).toContainText(project.name);

    await move.click();
    await dialog.getByRole('button', { name: en.move.removeProject }).click();
    await expect(dialog).toHaveCount(0);
    expect(await task()).toMatchObject({ area: 'work', project: '' });
    await move.click();
    await assignment.selectOption('personal');
    await expect(dialog).toHaveCount(0);
    expect(await task()).toMatchObject({ area: 'personal', project: '' });
    await move.click();
    await assignment.selectOption('');
    await expect(dialog).toHaveCount(0);
    expect(await task()).toMatchObject({ area: '', project: '' });

    await move.click();
    await dialog.getByRole('button', { name: en.move.waiting }).click();
    await afterInboxExit();
    await expect(toast).toContainText(en.toast.waiting);
    expect(await task()).toMatchObject({ availability: 'waiting', today_mark: '' });
    await tasks.update(id, { project: project.id });
    await undo.click();
    await expect(inboxLink).toBeVisible();
    expect(await task()).toMatchObject({
      availability: 'available',
      inbox_at: marked.inbox_at,
      today_mark: marked.today_mark,
      project: project.id,
    });

    await openFromInbox();
    await dialog.getByRole('button', { name: en.move.tomorrow }).click();
    await afterInboxExit();
    await expect(toast).toContainText(en.toast.snoozed);
    const tomorrow = await task();
    expect(tomorrow.availability).toBe('snoozed');
    await undo.click();
    await expect(inboxLink).toBeVisible();
    expect(await task()).toMatchObject({
      availability: 'available',
      inbox_at: marked.inbox_at,
      snooze_date: '',
      today_mark: marked.today_mark,
    });

    await openFromInbox();
    await dialog.getByRole('button', { name: en.move.nextWeek }).click();
    await afterInboxExit();
    const nextWeek = await task();
    expect(nextWeek.availability).toBe('snoozed');
    expect(new Date(String(nextWeek.snooze_date)).getUTCDay()).toBe(1);
    await undo.click();
    await expect(inboxLink).toBeVisible();

    await openFromInbox();
    await dialog.getByRole('button', { name: en.move.pickDate }).click();
    const date = dialog.locator('input[type="date"]');
    const health = await page.request.get('/api/health');
    const serverTime = new Date(health.headers().date ?? '');
    const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
      serverTime,
    );
    const nextDay = new Date(`${berlinDay}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const firstDay = nextDay.toISOString().slice(0, 10);
    await expect(date).toHaveAttribute('min', firstDay);
    await date.fill('2000-01-01');
    expect(await date.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(
      true,
    );
    await date.fill(firstDay);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-10-pick-date.png` });

    const updatePath = `**/api/collections/tasks/records/${id}`;
    await page.route(updatePath, (route) => route.fulfill({ status: 503, json: {} }));
    const snooze = dialog.getByRole('button', { name: en.move.snooze, exact: true });
    await snooze.click();
    await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(date).toHaveValue(firstDay);
    await page.unroute(updatePath);
    await snooze.click();
    await afterInboxExit();
    expect(await task()).toMatchObject({ availability: 'snoozed', snooze_date: firstDay });
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await projects.delete(project.id);
  }
});
