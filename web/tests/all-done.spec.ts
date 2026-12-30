import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('All done zeigt auch alte erledigte Aufgaben und holt eine davon zurück', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const phone = info.project.name.includes('phone');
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

  const olderTitle = 'Wartungsvertrag prüfen';
  const newerTitle = 'Rechnung ablegen';
  const openTitle = 'Zählerstand melden';
  const trashedTitle = 'Alten Entwurf ablegen';

  try {
    const newerId = await createTask(newerTitle, 'work');
    const olderId = await createTask(olderTitle, 'personal');
    const older = await tasks.update<{ completed_at: string }>(olderId, { status: 'done' });
    await tasks.update(newerId, { status: 'done' });
    await createTask(openTitle, 'work');
    const trashedId = await createTask(trashedTitle, 'work');
    await tasks.update(trashedId, { status: 'done' });
    await tasks.update(trashedId, { deleted_at: new Date().toISOString() });

    await page.clock.setFixedTime(new Date(Date.now() + 8 * 24 * 60 * 60 * 1000));
    await signIn(page, email, password);
    const workFilter = page.getByRole('button', { name: en.areaFilter.options.work, exact: true });
    await workFilter.click();
    await expect(page.getByRole('link', { name: `${openTitle} Work`, exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: en.doneList.title, exact: true })).toHaveCount(0);

    const appMenu = page.getByRole('button', { name: en.appMenu.open });
    const entryRole = phone ? 'button' : 'menuitem';
    const menu = phone
      ? page.getByRole('dialog', { name: en.appMenu.title })
      : page.getByRole('menu');
    const entryLabels = [en.allDone.title, en.appMenu.trash, en.settings.title, en.appMenu.signOut];
    if (phone) {
      const justDone = 'Gerade erledigte Aufgabe';
      await createTask(justDone, 'work');
      await page.reload();
      await page.getByRole('button', { name: en.task.completeTask(justDone) }).click();
      await expect(page.getByRole('status').filter({ hasText: en.toast.completed })).toBeVisible();
    }

    await appMenu.click();
    if (phone) {
      const close = menu.getByRole('button', { name: en.move.close });
      await expect(close).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(menu.getByRole('button', { name: en.appMenu.signOut })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(appMenu).toBeFocused();
      await appMenu.click();
      await expect(menu.getByRole(entryRole)).toHaveText(['', ...entryLabels]);
      await atRest(page);
      const bounds = await menu.boundingBox();
      expect(bounds && bounds.y + bounds.height).toBe(page.viewportSize()?.height);
    } else {
      await expect(menu.getByRole(entryRole)).toHaveText(entryLabels);
    }
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-14-app-menu.png` });
    await menu.getByRole(entryRole, { name: en.allDone.title, exact: true }).click();

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: en.allDone.title })).toBeVisible();
    await expect(main.getByRole('searchbox')).toHaveCount(0);
    const rows = main.getByRole('listitem');
    const olderRow = rows.filter({ hasText: olderTitle });
    await expect(rows.filter({ hasText: /Rechnung ablegen|Wartungsvertrag prüfen/ })).toHaveText([
      new RegExp(newerTitle),
      new RegExp(olderTitle),
    ]);
    const date = new Date(older.completed_at.replace(' ', 'T')).toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    await expect(olderRow).toContainText(en.allDone.completedOn(date));
    await expect(main.getByText(openTitle)).toHaveCount(0);
    await expect(main.getByText(trashedTitle)).toHaveCount(0);

    const reopen = olderRow.getByRole('button', { name: en.task.reopen, exact: true });
    if (info.project.name.includes('phone')) {
      await atRest(page);
      expect((await reopen.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-14-all-done.png` });

    await reopen.click();
    await expect(olderRow).toHaveCount(0);
    await expect(rows.filter({ hasText: newerTitle })).toBeVisible();

    if (info.project.name.includes('phone')) {
      await main.getByRole('link', { name: en.task.back }).click();
    }
    await expect(workFilter).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: en.areaFilter.options.personal, exact: true }).click();
    const reopened = page.getByRole('link', { name: `${olderTitle} Personal`, exact: true });
    await expect(reopened).toHaveCount(1);
    await page.reload();
    if (info.project.name.includes('phone')) {
      await expect(reopened).toBeVisible();
    } else {
      await expect(main.getByRole('heading', { name: en.allDone.title })).toBeVisible();
      await expect(rows.filter({ hasText: newerTitle })).toBeVisible();
      await expect(olderRow).toHaveCount(0);
      await expect(reopened).toBeVisible();
    }
  } finally {
    for (const id of taskIds) {
      await tasks.update(id, { deleted_at: new Date().toISOString() });
    }
  }
});

test('All done meldet eine leere Liste', async ({ page }, info) => {
  await page.route(
    (url) =>
      url.pathname === '/api/collections/tasks/records' &&
      url.searchParams.get('filter')?.includes('status = "done"') === true,
    (route) => route.fulfill({ json: { page: 1, perPage: 500, items: [] } }),
  );
  await signIn(page, email, password);
  await page.getByRole('button', { name: en.appMenu.open }).click();
  const entryRole = info.project.name.includes('phone') ? 'button' : 'menuitem';
  await page.getByRole(entryRole, { name: en.allDone.title, exact: true }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText(en.allDone.empty);
});

test('All done zeigt eine neu erledigte Aufgabe auch bei fehlgeschlagenem Nachladen', async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Die Sidebar bleibt nur am PC sichtbar');

  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const title = 'Projektabschluss bestätigen';
  const task = await tasks.create({
    owner: user.id,
    title,
    status: 'open',
    availability: 'available',
  });

  try {
    let fail = false;
    await page.route(
      (url) =>
        url.pathname === '/api/collections/tasks/records' &&
        url.searchParams.get('filter')?.includes('status = "done"') === true,
      (route) =>
        fail
          ? route.fulfill({ status: 400, json: { message: 'Test failure' } })
          : route.fulfill({ json: { page: 1, perPage: 500, items: [] } }),
    );
    await signIn(page, email, password);
    await page.getByRole('button', { name: en.appMenu.open }).click();
    await page.getByRole('menuitem', { name: en.allDone.title, exact: true }).click();
    const main = page.getByRole('main');
    await expect(main.getByRole('status')).toHaveText(en.allDone.empty);

    fail = true;
    await page.getByRole('button', { name: en.task.completeTask(title) }).click();
    await expect(main.getByRole('alert')).toContainText(en.inbox.loadFailed);
    await expect(main.getByRole('listitem').filter({ hasText: title })).toBeVisible();
  } finally {
    await tasks.update(task.id, { deleted_at: new Date().toISOString() });
  }
});
