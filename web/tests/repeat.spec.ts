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

test('Repeat: Vorlauf, Folgetask auf beiden Geräten und genau eine Task nach Undo', async ({
  page,
  browser,
  baseURL,
}, info) => {
  const phone = info.project.name.includes('phone');
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const title = 'Transfer rent';
  const year = new Date().getFullYear() + 1;
  const original = await tasks.create({
    owner: user.id,
    title,
    area: 'personal',
    status: 'open',
    availability: 'available',
    due_date: `${year}-01-31`,
    note: 'Check the bank statement before transferring.',
  });
  const other = await browser.newPage({ baseURL: baseURL ?? new URL(pb.baseURL).origin });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const matching = () =>
    tasks.getFullList({ filter: pb.filter('title={:title} && deleted_at=""', { title }) });
  try {
    await signIn(page, email, password);
    await signIn(other, email, password);
    await page.getByRole('link', { name: new RegExp(title) }).click();
    if (phone) await button(en.inspector.title).click();
    if ((await button(en.details.title).getAttribute('aria-expanded')) === 'false') {
      await button(en.details.title).click();
    }
    await button(en.repeat.field).click();
    await button(en.repeat.monthly).click();
    await button(en.repeat.show).click();
    await button(en.repeat.custom).click();
    const input = page.getByRole('textbox', { name: en.repeat.input });
    await input.fill('28');
    await button(en.dueDate.save).click();
    await expect(page.getByRole('alert')).toHaveText(en.repeat.invalid(27));
    await atRest(page);
    await page.screenshot({ path: `${shots}/${info.project.name}-126-custom.png` });
    await input.fill('5');
    await button(en.dueDate.save).click();
    await expect(button(en.repeat.show)).toContainText(en.repeat.days(5));
    await expect(button(en.repeat.show)).toBeFocused();
    for (const look of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset.appearance = value), look);
      await atRest(page);
      await page.screenshot({ path: `${shots}/${info.project.name}-126-${look}.png` });
    }
    if (phone) await button(en.move.close).click();
    await button(en.task.complete).click();
    const lastDay = new Date(Date.UTC(year, 2, 0)).getUTCDate();
    await expect(page.getByText(en.toast.completedNext(`${lastDay}.02.${year}`))).toBeVisible();
    for (const device of [page, other]) {
      const group = device.getByRole('region', { name: en.move.snoozed, exact: true });
      const toggle = group.locator('.task-group-toggle');
      await expect(toggle).toBeVisible();
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
      await expect(group.getByText(title, { exact: true })).toBeVisible();
    }
    expect(await matching()).toHaveLength(2);
    await atRest(page);
    await page.screenshot({ path: `${shots}/${info.project.name}-126-toast.png` });
    const response = page.waitForResponse('**/tasks/' + original.id + '/undo-complete');
    await button(en.toast.undo).click();
    expect((await response).ok()).toBe(true);
    const remaining = await matching();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({
      id: original.id,
      status: 'open',
      repeat: 'monthly',
      show_in_inbox: 5,
    });
    for (const device of [page, other]) {
      await expect(
        device.getByRole('region', { name: en.move.snoozed, exact: true }).getByText(title),
      ).toHaveCount(0);
      await expect(device.getByRole('link', { name: new RegExp(title) })).toBeVisible();
    }

    await page.getByRole('link', { name: new RegExp(title) }).click();
    if (phone) await button(en.inspector.title).click();
    if ((await button(en.details.title).getAttribute('aria-expanded')) === 'false') {
      await button(en.details.title).click();
    }
    await button(en.repeat.field).click();
    await button(en.repeat.yearly).click();
    await button(en.repeat.show).click();
    await input.fill('365');
    await button(en.dueDate.save).click();
    await expect(page.getByRole('alert')).toHaveText(en.repeat.invalid(364));
    await input.fill('364');
    await button(en.dueDate.save).click();
    await expect(button(en.repeat.show)).toContainText(en.repeat.days(364));
    await button(en.repeat.field).click();
    await button(en.repeat.monthly).click();
    await expect(button(en.repeat.show)).toContainText(en.repeat.days(27));
    await button(en.dueDate.field).click();
    await button(en.dueDate.remove).click();
    await expect(button(en.dueDate.field)).toContainText(en.dueDate.unset);
    await expect(button(en.repeat.field)).toHaveCount(0);
    await expect(button(en.repeat.show)).toHaveCount(0);
    expect(await tasks.getOne(original.id)).toMatchObject({ repeat: '', show_in_inbox: 0 });
  } finally {
    await other.close();
    for (const task of await matching())
      await tasks.update(task.id, { deleted_at: new Date().toISOString() });
  }
});
