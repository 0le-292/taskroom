import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Eine verlorene Antwort erzeugt keinen zweiten TEP, die Sidebar zählt auf beiden Geräten mit', async ({
  page,
  browser,
  baseURL,
}, info) => {
  await signIn(page, email, password);
  const other = await browser.newPage({ baseURL: baseURL ?? new URL(page.url()).origin });
  try {
    await signIn(other, email, password);
    const link = other.locator('a[href="/teps"]');
    await expect(link).toHaveText(en.teps.title);
    await page.locator('a[href="/teps"]').click();
    await page.getByRole('button', { name: en.teps.create }).click();
    const title = 'Stretch ' + info.project.name;
    await page.getByRole('textbox', { name: en.teps.field }).fill(title);
    await page.route(
      '**/collections/teps/records',
      async (route) => {
        const result = await route.fetch();
        expect(result.ok()).toBe(true);
        await route.abort();
      },
      { times: 1 },
    );
    await page.getByRole('button', { name: en.projects.save, exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(link.locator('.count')).toHaveText('1');
    const check = page.getByRole('checkbox', { name: title });
    await check.click();
    await expect(link).toHaveText(en.teps.title);
    await check.click();
    await expect(link.locator('.count')).toHaveText('1');
    await link.click();
    await expect(other.getByRole('checkbox', { name: title })).toHaveCount(1);
    await other.getByRole('button', { name: en.projects.actions(title) }).click();
    await other.locator('button.menu-item').filter({ hasText: en.teps.delete }).click();
    await other
      .getByRole('dialog')
      .getByRole('button', { name: en.teps.delete, exact: true })
      .click();
    await expect(check).toHaveCount(0);
  } finally {
    await other.close();
  }
});
