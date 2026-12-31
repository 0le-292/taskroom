import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');
test('TEP anlegen, abhaken, bearbeiten, pausieren und löschen', async ({ page }, info) => {
  await signIn(page, email, password);
  const title = 'Lesen ' + info.project.name;
  const link = page.getByRole('link', { name: /^TEPs/ });
  await link.click();
  await page.getByRole('button', { name: en.teps.create }).click();
  const field = page.getByRole('textbox', { name: en.teps.field });
  await field.fill(title);
  const save = page.getByRole('button', { name: en.projects.save, exact: true });
  await page.route('**/collections/teps/records', (route) => route.abort(), { times: 1 });
  await save.click();
  await expect(page.getByRole('alert')).toContainText(en.toast.notSaved);
  await expect(field).toHaveValue(title);
  await save.click();
  const check = page.getByRole('checkbox', { name: title });
  await expect(check).toBeVisible();
  await page.route('**/teps/*/check', (route) => route.abort(), { times: 1 });
  await check.click();
  await expect(page.getByRole('alert')).toContainText(en.toast.notSaved);
  await expect(check).not.toBeChecked();
  await check.click();
  await expect(check).toBeChecked();
  await check.click();
  await expect(check).not.toBeChecked();
  await page.getByText(title, { exact: true }).click();
  await expect(page.getByRole('img', { name: en.teps.weekSummary(0, 1) })).toBeVisible();
  async function action(name: string) {
    await atRest(page);
    await page.getByRole('button', { name: en.projects.actions(title) }).click();
    await page.locator('button.menu-item').filter({ hasText: name }).click();
  }
  await action(en.teps.edit);
  await page.getByRole('button', { name: en.teps.weekdays.mon, exact: true }).click();
  await save.click();
  await expect(page.locator('.tep-meta').first()).toContainText(en.teps.weekdays.mon);
  await action(en.teps.pause);
  await page.getByRole('button', { name: /Paused/ }).click();
  await action(en.teps.resume);
  await expect(page.locator('.teps-content > .tep-list').getByText(title)).toBeVisible();
  await expect(page.getByRole('button', { name: /Paused/ })).toHaveCount(0);
  await action(en.teps.delete);
  await page.route(
    '**/collections/teps/records/*',
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort();
    },
    { times: 1 },
  );
  const confirm = page
    .getByRole('dialog')
    .getByRole('button', { name: en.teps.delete, exact: true });
  await confirm.click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(en.toast.notSaved);
  await confirm.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});
