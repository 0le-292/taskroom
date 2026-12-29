/// <reference lib="dom" />

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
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

    const inbox = page.locator('section[aria-labelledby="inbox-heading"] > ul');
    const inboxLink = inbox.getByRole('link', { name: new RegExp(title) });
    const move = page.getByRole('button', { name: en.move.title, exact: true });
    const choices = page.getByRole(isPhone ? 'dialog' : 'region', { name: en.move.title });
    const assignment = choices.getByRole('group', { name: en.move.assignment });
    const work = assignment.getByRole('group', { name: en.areaFilter.options.work });
    const projectRow = work.getByRole('button', { name: projectName, exact: true });
    const noArea = assignment.getByRole('button', { name: en.move.unassigned });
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
    const complete = page.getByRole('button', { name: en.task.complete, exact: true });
    await atRest(page);
    const moveBox = await move.boundingBox();
    const completeBox = await complete.boundingBox();
    if (moveBox === null || completeBox === null) throw new Error('Task actions are missing');
    if (isPhone) {
      expect(moveBox.x).toBeLessThan(completeBox.x);
      expect(moveBox.width).toBeLessThan(completeBox.width);
    } else {
      expect(completeBox.x).toBeLessThan(moveBox.x);
      expect(completeBox.width).toBeCloseTo(moveBox.width, 0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(choices.getByRole('button', { name: en.move.close })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(choices).toHaveCount(0);
      await expect(move).toBeFocused();
      await move.click();
      await atRest(page);
      const menuBox = await choices.boundingBox();
      if (menuBox === null) throw new Error('Move menu is missing');
      expect(menuBox.y).toBeGreaterThan(moveBox.y + moveBox.height);
      expect(menuBox.x + menuBox.width).toBeCloseTo(moveBox.x + moveBox.width, 0);
    }
    await page.mouse.click(4, 4);
    await expect(choices).toHaveCount(0);
    await move.click();
    await expect(noArea).toHaveAttribute('aria-current', 'true');
    await expect(projectRow.locator('.project-symbol')).toBeVisible();
    await expect(work.locator('.move-area-title .color-dot')).toHaveCount(0);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-10-move.png` });

    await page.route(updatePath, (route) => route.fulfill({ status: 503, json: {} }));
    await projectRow.click();
    await expect(choices.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(noArea).toHaveAttribute('aria-current', 'true');
    expect(await task()).toMatchObject({ area: '', project: '' });
    await page.unroute(updatePath);
    await choices.getByRole('button', { name: en.inbox.retry, exact: true }).click();
    await expect(choices).toHaveCount(0);
    expect(await task()).toMatchObject({
      area: 'work',
      project: project.id,
      availability: 'available',
    });
    if (!isPhone) await expect(inboxLink).toContainText(projectName);

    await move.click();
    await expect(projectRow).toHaveAttribute('aria-current', 'true');
    await work.getByRole('button', { name: en.move.areaOnly(en.areaFilter.options.work) }).click();
    await expect(choices).toHaveCount(0);
    expect(await task()).toMatchObject({ area: 'work', project: '' });
    await move.click();
    await assignment
      .getByRole('button', { name: en.move.areaOnly(en.areaFilter.options.personal) })
      .click();
    await expect(choices).toHaveCount(0);
    expect(await task()).toMatchObject({ area: 'personal', project: '' });
    await move.click();
    await noArea.click();
    await expect(choices).toHaveCount(0);
    expect(await task()).toMatchObject({ area: '', project: '' });

    await move.click();
    await choices.getByRole('button', { name: en.move.waiting }).click();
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
    await choices.getByRole('button', { name: en.move.tomorrow }).click();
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
    await choices.getByRole('button', { name: en.move.nextWeek }).click();
    await afterInboxExit();
    const nextWeek = await task();
    expect(nextWeek.availability).toBe('snoozed');
    expect(new Date(String(nextWeek.snooze_date)).getUTCDay()).toBe(1);
    await undo.click();
    await expect(inboxLink).toBeVisible();

    await openFromInbox();
    await choices.getByRole('button', { name: en.move.pickDate }).click();
    const date = choices.getByRole('textbox', { name: en.move.pickDate });
    const calendar = choices.getByLabel(en.move.calendar);
    const snooze = choices.getByRole('button', { name: en.move.snooze, exact: true });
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
    await expect(choices.getByRole('alert')).toHaveText(en.move.invalidDate(shownDate));
    await calendar.fill(firstDay);
    await expect(date).toHaveValue(shownDate);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-10-pick-date.png` });

    await page.route(updatePath, (route) => route.fulfill({ status: 503, json: {} }));
    await snooze.click();
    await expect(choices.getByRole('alert')).toHaveText(en.toast.notSaved);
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
