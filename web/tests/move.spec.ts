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
  const projectName = 'Website relaunch';
  const project = await projects.create({ owner: user.id, name: projectName, area: 'work' });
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
    const updatePath = `**/api/collections/tasks/records/${id}`;
    await page.clock.install();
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
    await page.route(updatePath, (route) => route.fulfill({ status: 503, json: {} }));
    await assignment.selectOption(project.id);
    await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(assignment).toHaveValue(project.id);
    expect(await task()).toMatchObject({ area: '', project: '' });
    await page.unroute(updatePath);
    await dialog.getByRole('button', { name: en.inbox.retry, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(await task()).toMatchObject({
      area: 'work',
      project: project.id,
      availability: 'available',
    });
    if (!isPhone) await expect(inboxLink).toContainText(projectName);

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
    const date = dialog.getByRole('textbox', { name: en.move.pickDate });
    const calendar = dialog.getByLabel(en.move.calendar);
    const snooze = dialog.getByRole('button', { name: en.move.snooze, exact: true });
    const health = await page.request.get('/api/health');
    const serverTime = new Date(health.headers().date ?? '');
    const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
      serverTime,
    );
    const nextDay = new Date(`${berlinDay}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const firstDay = nextDay.toISOString().slice(0, 10);
    const shownDate = new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(nextDay);
    await expect(calendar).toHaveAttribute('min', firstDay);
    await date.fill('01.01.2000');
    await snooze.click();
    await expect(dialog.getByRole('alert')).toHaveText(en.move.invalidDate(shownDate));
    await calendar.fill(firstDay);
    await expect(date).toHaveValue(shownDate);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-10-pick-date.png` });

    await page.route(updatePath, (route) => route.fulfill({ status: 503, json: {} }));
    await snooze.click();
    await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(date).toHaveValue(shownDate);
    await page.unroute(updatePath);
    await snooze.click();
    await afterInboxExit();
    expect(await task()).toMatchObject({ availability: 'snoozed', snooze_date: firstDay });

    // Simulate the server returning a due task while the browser remains on the same page.
    await tasks.update(id, { availability: 'available' });
    await page.clock.fastForward(30_001);
    await expect(inboxLink).toBeVisible();
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await projects.delete(project.id);
  }
});
