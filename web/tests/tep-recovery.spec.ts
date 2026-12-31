/// <reference lib="dom" />

import { expect, test, type Page, type Route } from '@playwright/test';
import PocketBase from 'pocketbase';
import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

async function tepSession(baseURL: string | undefined) {
  const pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  return { owner: record.id, teps: pb.collection('teps') };
}

async function openTeps(page: Page) {
  await signIn(page, email, password);
  await page.locator('a[href="/teps"]').click();
}

test('Offline bleiben Haken und Löschen aus, bis man selbst erneut bestätigt', async ({
  page,
  context,
  baseURL,
}) => {
  const { owner, teps } = await tepSession(baseURL);
  const tep = await teps.create<{ id: string; title: string }>({
    owner,
    title: 'Lesen',
    days: Object.keys(en.teps.weekdays),
  });
  try {
    await openTeps(page);
    const check = page.getByRole('checkbox', { name: tep.title });
    await expect(check).toBeVisible();
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await check.click();
    await expect(page.locator('.tep-row [role="alert"]')).toHaveText(en.toast.notSaved);
    await expect(check).not.toBeChecked();
    await page.getByRole('button', { name: en.projects.actions(tep.title) }).click();
    await page.locator('button.menu-item').filter({ hasText: en.teps.delete }).click();
    const dialog = page.getByTestId('tep-dialog');
    await dialog.getByRole('button', { name: en.teps.delete }).click();
    await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
    await dialog.getByRole('button', { name: en.projects.cancel }).click();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.reload();
    await expect(check).toBeVisible();
    await expect(check).not.toBeChecked();
  } finally {
    await teps.delete(tep.id);
  }
});

test('Erneutes Speichern nach verlorener Antwort erhält Änderungen vom zweiten Gerät', async ({
  page,
  baseURL,
}) => {
  const { teps } = await tepSession(baseURL);
  await openTeps(page);
  await page.getByRole('button', { name: en.teps.create }).click();
  const field = page.getByRole('textbox', { name: en.teps.field });
  const save = page.getByRole('button', { name: en.projects.save, exact: true });
  await field.fill('Lesen');
  let id = '';
  await page.route(
    '**/collections/teps/records',
    async (route) => {
      const response = await route.fetch();
      id = ((await response.json()) as { id: string }).id;
      await route.abort();
    },
    { times: 1 },
  );
  await page.route('**/collections/teps/records/*', (route) => route.abort(), { times: 1 });
  try {
    await save.click();
    await expect(page.getByRole('alert')).toHaveText(en.toast.notSaved);
    await teps.update(id, { title: 'Roman lesen' });
    await page.getByRole('button', { name: en.teps.weekdays.mon, exact: true }).click();
    await save.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await teps.getOne(id)).toMatchObject({ title: 'Roman lesen', days: ['mon'] });
  } finally {
    if (id) await teps.delete(id);
  }
});

test('Auch beim längsten Titel bleiben der leere Verlauf und das Menü lesbar', async ({
  page,
  baseURL,
}, info) => {
  const { owner, teps } = await tepSession(baseURL);
  const title = 'W'.repeat(500);
  // A new TEP for a different weekday has no due days yet.
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Berlin' })
    .format(new Date())
    .toLowerCase();
  const tep = await teps.create({
    owner,
    title,
    days: [day === 'mon' ? 'tue' : 'mon'],
  });
  try {
    await openTeps(page);
    await page.getByText(title, { exact: true }).click();
    await expect(page.getByText(en.teps.noHistory)).toBeVisible();
    await page.getByRole('button', { name: en.projects.actions(title) }).click();
    const edit = page.locator('button.menu-item').filter({ hasText: en.teps.edit });
    await expect(edit).toBeInViewport();
    if (info.project.name.includes('phone')) {
      const heading = page.getByRole('dialog').getByRole('heading');
      await expect(heading).toBeVisible();
      await atRest(page);
      expect(await heading.evaluate((h) => h.scrollHeight <= h.clientHeight)).toBe(true);
    }
    await edit.click();
    await expect(page.getByRole('textbox', { name: en.teps.field })).toHaveValue(title);
  } finally {
    await teps.delete(tep.id);
  }
});

test('Während des Abhakens bleibt eine Umbenennung vom zweiten Gerät erhalten', async ({
  page,
  baseURL,
}) => {
  const { owner, teps } = await tepSession(baseURL);
  const tep = await teps.create({ owner, title: 'Lesen', days: Object.keys(en.teps.weekdays) });
  try {
    await openTeps(page);
    let hold!: (route: Route) => void;
    const pending = new Promise<Route>((resolve) => {
      hold = resolve;
    });
    await page.route('**/teps/*/check', hold, { times: 1 });
    const check = page.getByRole('checkbox', { name: 'Lesen' });
    await check.click();
    const request = await pending;
    await expect(check).toBeChecked();
    await teps.update(tep.id, { title: 'Roman lesen' });
    const renamed = page.getByRole('checkbox', { name: 'Roman lesen' });
    await expect(renamed).toBeChecked();
    await expect(page.locator('a[href="/teps"] .count')).toHaveCount(0);
    await request.abort();
    await expect(page.locator('.tep-row [role="alert"]')).toHaveText(en.toast.notSaved);
    await expect(renamed).not.toBeChecked();
    await expect(page.locator('a[href="/teps"] .count')).toHaveText('1');
  } finally {
    await teps.delete(tep.id);
  }
});
