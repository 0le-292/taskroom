import { expect, test } from '@playwright/test';

import { en } from '../src/i18n/en';

/**
 * M1.1: Anmeldung und leere Oberfläche, mit Screenshots für den Vergleich mit der Vorlage
 * (docs/konzept/assets/screenshots/). Die Bilder landen in SCREENSHOT_DIR.
 */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('anmelden, leere Inbox sehen, abmelden', async ({ page }, testInfo) => {
  const shot = (name: string) =>
    page.screenshot({ path: `${shots}/${testInfo.project.name}-${name}.png` });

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: en.login.title })).toBeVisible();
  // Erstbesuch: kein Hinweis auf eine abgelaufene Sitzung.
  await expect(page.getByText(en.login.expired)).toHaveCount(0);
  await shot('1-login');

  await page.getByLabel(en.login.email).fill(email);
  await page.getByLabel(en.login.password).fill('falsch-falsch-falsch');
  await page.getByRole('button', { name: en.login.submit }).click();
  await expect(page.getByRole('alert')).toHaveText(en.login.wrongCredentials);

  await page.getByLabel(en.login.password).fill(password);
  await page.getByRole('button', { name: en.login.submit }).click();
  await expect(page.getByText(en.inbox.zero)).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await shot('2-inbox-zero');

  // Nach dem Neuladen bleibt man angemeldet.
  await page.reload();
  await expect(page.getByText(en.inbox.zero)).toBeVisible();

  await page.getByRole('button', { name: en.appMenu.open }).click();
  const entryRole = testInfo.project.name.includes('phone') ? 'button' : 'menuitem';
  const signOut = page.getByRole(entryRole, { name: en.appMenu.signOut });
  await expect(signOut).toBeVisible();
  await shot('3-app-menu');

  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
  // Eine bewusste Abmeldung ist kein Ablauf.
  await expect(page.getByText(en.login.expired)).toHaveCount(0);
});

test('abgelaufene Anmeldung führt mit Hinweis zur Anmeldung', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel(en.login.email).fill(email);
  await page.getByLabel(en.login.password).fill(password);
  await page.getByRole('button', { name: en.login.submit }).click();
  await expect(page.getByText(en.inbox.zero)).toBeVisible();

  // Ablauf nachstellen: ein Token mit Ablauf in der Vergangenheit im Speicher der App.
  await page.evaluate(() => {
    const key = 'pocketbase_auth';
    const stored = JSON.parse(localStorage.getItem(key) ?? '{}') as { token?: string };
    const encode = (value: object) =>
      btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const expired = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp: 1, id: 'x' })}.sig`;
    localStorage.setItem(key, JSON.stringify({ ...stored, token: expired }));
  });
  await page.reload();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(en.login.expired)).toBeVisible();
});
