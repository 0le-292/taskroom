/// <reference lib="dom" />

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Search findet Aufgaben in allen Areas und öffnet auch alte erledigte Aufgaben', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const taskIds: string[] = [];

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
    await createTask('Müller anrufen', 'work');
    const waiting = await createTask('Müller Rückfrage', 'personal');
    await tasks.update(waiting, { availability: 'waiting' });
    const snoozed = await createTask('Müller Unterlagen', 'side_projects');
    await tasks.update(snoozed, { availability: 'snoozed', snooze_date: 'tomorrow' });
    const done = await createTask('Müller Angebot', 'work');
    await tasks.update(done, { status: 'done' });
    const trashed = await createTask('Müller Entwurf', 'work');
    await tasks.update(trashed, { deleted_at: new Date().toISOString() });

    await page.clock.install();
    await signIn(page, email, password);
    const sidebar = page.getByRole('navigation', { name: en.inbox.title });
    const inbox = sidebar.getByRole('region', { name: /^Inbox/ });
    const search = sidebar.getByRole('searchbox', { name: en.search.field });
    const clear = sidebar.getByRole('button', { name: en.search.clear });
    const results = sidebar.getByRole('region', { name: en.search.results });
    const doneGroup = sidebar.getByRole('region', { name: en.doneList.title, exact: true });
    const workFilter = sidebar.getByRole('button', {
      name: en.areaFilter.options.work,
      exact: true,
    });
    const back = page.getByRole('link', { name: en.task.back, exact: true });
    const isPhone = info.project.name.includes('phone');

    await workFilter.click();
    await expect(inbox.getByRole('link', { name: 'Müller anrufen' })).toBeVisible();
    await expect(doneGroup).toBeVisible();
    await search.fill('  ÜLLER  ');
    await expect(results.getByRole('link')).toHaveCount(4);
    await expect(
      results.getByRole('link', { name: 'Müller anrufen Work', exact: true }),
    ).toBeVisible();
    await expect(
      results.getByRole('link', { name: 'Müller Rückfrage Personal Waiting' }),
    ).toBeVisible();
    await expect(
      results.getByRole('link', { name: 'Müller Unterlagen Side projects Snoozed' }),
    ).toBeVisible();
    await expect(results.getByRole('link', { name: 'Müller Angebot Work Done' })).toBeVisible();
    await expect(results.getByText('Müller Entwurf')).toHaveCount(0);
    await expect(inbox).toBeHidden();
    await expect(doneGroup).toBeHidden();
    await expect(workFilter).toHaveAttribute('aria-pressed', 'true');
    if (isPhone) {
      expect((await search.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      expect((await clear.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-13-search.png` });

    // Ein Hintergrundfehler lässt bereits geladene Treffer sichtbar.
    const searchEndpoint = (url: URL) => url.pathname === '/api/taskroom/search';
    await page.route(searchEndpoint, (route) => route.fulfill({ status: 503 }));
    await page.clock.fastForward(30_001);
    const retry = results.getByRole('button', { name: en.inbox.retry, exact: true });
    await expect(retry).toBeVisible();
    await expect(results.getByRole('link')).toHaveCount(4);
    await page.unroute(searchEndpoint);
    await retry.click();
    await expect(retry).toHaveCount(0);

    // Der Server berechnet Mitternacht im Go-Test. Die Suche übernimmt den neuen Stand.
    await tasks.update(snoozed, { availability: 'available' });
    await page.clock.fastForward(30_001);
    await expect(
      results.getByRole('link', { name: 'Müller Unterlagen Side projects', exact: true }),
    ).toBeVisible();

    await search.fill('kein passender Titel');
    await expect(results.getByRole('status')).toHaveText(en.search.empty);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(inbox).toBeVisible();
    await expect(doneGroup).toBeVisible();

    await search.fill('Müller');
    await expect(results.getByRole('link')).toHaveCount(4);
    await workFilter.focus();
    await page.keyboard.press('Escape');
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(inbox).toBeVisible();
    await expect(workFilter).toHaveAttribute('aria-pressed', 'true');

    await search.fill('Müller');
    await expect(results.getByRole('link')).toHaveCount(4);
    await clear.click();
    await expect(inbox).toBeVisible();

    await search.fill('Müller');
    await expect(results.getByRole('link')).toHaveCount(4);
    await search.fill('');
    await expect(results).toHaveCount(0);
    await expect(inbox).toBeVisible();

    // Nach acht Tagen fällt die erledigte Task aus dem Workset, bleibt aber auffindbar.
    await page.clock.setFixedTime(new Date(Date.now() + 8 * 24 * 60 * 60 * 1000));
    await page.reload();
    await expect(inbox.getByRole('link', { name: 'Müller anrufen' })).toBeVisible();
    await expect(doneGroup).toHaveCount(0);
    await search.fill('Müller Angebot');
    await results.getByRole('link', { name: 'Müller Angebot Work Done' }).click();
    await expect(page.getByRole('button', { name: en.task.rename('Müller Angebot') })).toHaveText(
      'Müller Angebot',
    );
    await page.getByRole('button', { name: en.task.reopen, exact: true }).click();
    if (isPhone) await back.click();
    await expect(
      results.getByRole('link', { name: 'Müller Angebot Work', exact: true }),
    ).toBeVisible();
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { deleted_at: new Date().toISOString() });
    }
  }
});
