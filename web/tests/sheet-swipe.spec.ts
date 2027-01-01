/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

// Playwright supports pointer drags across browsers, including phone-sized Firefox.
async function pull(page: Page, sheet: Locator, fraction: number) {
  await expect(sheet).toBeVisible();
  await atRest(page);
  const { x, y, width, height } = (await sheet.boundingBox())!;
  const start = y + height * 0.1;
  await page.mouse.move(x + width / 2, start);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, start + height * fraction, { steps: 12 });
  await expect
    .poll(async () => (await sheet.boundingBox())?.y)
    .toBeGreaterThan(y + (height * fraction) / 2);
  // A fast flick dismisses even below half height. Pause before releasing the short pull.
  if (fraction < 0.5) await page.waitForTimeout(100);
  await page.mouse.up();
  return y;
}

test('New task: kurzes Ziehen federt zurück, Wegwischen behält den Titel, Cancel verwirft ihn', async ({
  page,
}, info) => {
  test.skip(!info.project.name.includes('phone'), 'Sheets nur am Handy');
  await signIn(page, email, password);
  const open = page.getByRole('button', { name: en.capture.open });
  const sheet = page.getByRole('dialog', { name: en.capture.title });
  const field = sheet.getByLabel(en.capture.field);
  await open.click();
  await field.fill('Angebot prüfen');
  const top = await pull(page, sheet, 0.12);
  await expect.poll(async () => (await sheet.boundingBox())?.y).toBeCloseTo(top, 0);
  await pull(page, sheet, 0.75);
  await expect(sheet).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await expect(field).toHaveValue('Angebot prüfen');
  await sheet.getByRole('button', { name: en.capture.cancel }).click();
  await open.click();
  await expect(field).toHaveValue('');
});
