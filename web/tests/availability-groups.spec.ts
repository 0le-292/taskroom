/// <reference lib="dom" />

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';
import { shortDate } from './short-date';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Waiting, Snoozed und Today in Inbox und Task view', async ({ page, baseURL }, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const taskIds: string[] = [];
  const isPhone = info.project.name.includes('phone');
  const activeTitle = 'Review the draft';
  const waitingTitle = 'Get a reply';
  const snoozedTitle = 'Buy a train ticket';

  async function createTask(title: string, area: string): Promise<string> {
    const task = await tasks.create({
      owner: user.id,
      title,
      area,
      status: 'open',
      availability: 'available',
    });
    taskIds.push(task.id);
    return task.id;
  }

  try {
    const waitingId = await createTask(waitingTitle, 'work');
    await tasks.update(waitingId, { availability: 'waiting' });
    const snoozedId = await createTask(snoozedTitle, 'personal');
    const snoozed = await tasks.update(snoozedId, {
      availability: 'snoozed',
      snooze_date: 'tomorrow',
    });
    const activeId = await createTask(activeTitle, 'work');
    const active = await tasks.getOne(activeId);

    await page.clock.install();
    await signIn(page, email, password);

    const inbox = page.locator('section[aria-labelledby="inbox-heading"] > ul');
    const inboxTitles = inbox.locator('.task-row-content > .task-row-title');
    const activeLink = inbox.getByRole('link', { name: `${activeTitle} Work`, exact: true });
    const rowStar = inbox.getByRole('button', { name: en.task.todayForTask(activeTitle) });
    const detailStar = page.getByRole('button', { name: en.task.today, exact: true });
    const waiting = page.getByRole('region', { name: en.move.waiting, exact: true });
    const snoozedGroup = page.getByRole('region', { name: en.move.snoozed, exact: true });
    const waitingToggle = waiting.getByRole('button', { name: `${en.move.waiting} 1` });
    const snoozedToggle = snoozedGroup.getByRole('button', { name: `${en.move.snoozed} 1` });
    const back = page.getByRole('link', { name: en.task.back, exact: true });

    await expect(waitingToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(snoozedToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(waiting.getByRole('link')).toHaveCount(0);
    await expect(snoozedGroup.getByRole('link')).toHaveCount(0);

    const area = (label: string) =>
      page.getByRole('group', { name: en.areaFilter.label }).getByRole('button', { name: label });
    await area(en.areaFilter.options.work).click();
    await expect(waitingToggle).toBeVisible();
    await expect(snoozedGroup).toHaveCount(0);
    await area(en.areaFilter.options.personal).click();
    await expect(waiting).toHaveCount(0);
    await expect(snoozedToggle).toBeVisible();
    await area(en.areaFilter.options.all).click();

    await waitingToggle.click();
    await snoozedToggle.click();
    await expect(waiting.getByRole('link', { name: waitingTitle })).toBeVisible();
    await expect(
      snoozedGroup.getByText(en.move.until(shortDate(String(snoozed.snooze_date)))),
    ).toBeVisible();
    const waitingReturn = waiting.getByRole('button', { name: en.move.backToInbox });
    const snoozedReturn = snoozedGroup.getByRole('button', { name: en.move.backToInbox });
    // DESIGN.md 8.2: Nur der unmarkierte Stern wartet am PC auf Hover oder Fokus.
    await expect(waitingReturn).toHaveCSS('opacity', '1');
    await expect(snoozedReturn).toHaveCSS('opacity', '1');
    if (isPhone) {
      await expect(rowStar).toHaveCSS('opacity', '1');
      await atRest(page);
      expect((await waitingReturn.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    } else {
      await page.mouse.move(0, 0);
      await waitingReturn.focus();
      await expect(waitingReturn).toBeFocused();
      await expect(waitingReturn).toHaveCSS('opacity', '1');
      await expect(rowStar).toHaveCSS('opacity', '0');
      await rowStar.focus();
      await expect(rowStar).toHaveCSS('opacity', '1');
    }

    const before = await inboxTitles.allTextContents();
    await rowStar.click();
    await expect(rowStar).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL('/');
    await expect(inboxTitles).toHaveText(before);
    expect(await tasks.getOne(activeId)).toMatchObject({ inbox_at: active.inbox_at });

    if (isPhone) {
      await page.screenshot({ path: `${shots}/${info.project.name}-issue-11-inbox.png` });
    }
    await activeLink.click();
    await expect(detailStar).toHaveAttribute('aria-pressed', 'true');
    if (!isPhone) await snoozedReturn.hover();
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-11-today.png` });

    await detailStar.click();
    await expect(detailStar).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(`/tasks/${activeId}`);
    expect(await tasks.getOne(activeId)).toMatchObject({
      today_mark: '',
      inbox_at: active.inbox_at,
    });
    if (isPhone) await back.click();
    await expect(rowStar).toHaveAttribute('aria-pressed', 'false');
    await expect(inboxTitles).toHaveText(before);

    await waitingReturn.click();
    await expect(inboxTitles.first()).toHaveText(waitingTitle);
    await expect(waiting).toHaveCount(0);
    await snoozedReturn.click();
    await expect(inboxTitles.first()).toHaveText(snoozedTitle);
    await expect(snoozedGroup).toHaveCount(0);
    expect(await tasks.getOne(snoozedId)).toMatchObject({
      availability: 'available',
      snooze_date: '',
    });

    await rowStar.click();
    await expect(rowStar).toHaveAttribute('aria-pressed', 'true');

    // Ein fehlgeschlagener Hintergrundabruf lässt die geladene Inbox bedienbar.
    const worksetUrl = (url: URL) => url.pathname === '/api/collections/tasks/records';
    await page.route(worksetUrl, (route) => route.fulfill({ status: 503 }));
    await page.clock.fastForward(30_000);
    const retry = page.getByRole('button', { name: en.inbox.retry, exact: true });
    await expect(retry).toBeVisible();
    await expect(activeLink).toBeVisible();
    await expect(rowStar).toHaveAttribute('aria-pressed', 'true');
    await page.unroute(worksetUrl);
    await retry.click();
    await expect(retry).toHaveCount(0);

    await tasks.update(snoozedId, { availability: 'snoozed', snooze_date: 'tomorrow' });
    await page.clock.fastForward(30_000);
    await expect(snoozedToggle).toBeVisible();
    await snoozedToggle.click();
    await expect(snoozedGroup.getByRole('link', { name: snoozedTitle })).toBeVisible();

    // Der Server berechnet Mitternacht im Go-Test. Hier übernimmt die offene App den neuen Stand.
    await tasks.update(snoozedId, { availability: 'available' });
    await tasks.update(activeId, { today_mark: '' });
    await page.clock.fastForward(30_000);
    await expect(snoozedGroup).toHaveCount(0);
    await expect(inboxTitles.first()).toHaveText(snoozedTitle);
    await expect(rowStar).toHaveAttribute('aria-pressed', 'false');
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { deleted_at: new Date().toISOString() });
    }
  }
});
