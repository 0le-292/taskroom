/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

/**
 * Abnahme M4 als ein Ablauf auf zwei getrennt angemeldeten Geräten: Am Handy ohne Netz schreiben, am
 * Mac dieselbe Note ändern, das Handy fragt nach. Klickliste: docs/abnahme/m4.md, Schritte 3 bis 5.
 * Die Einzelheiten prüft note-safety.spec.ts.
 */
const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const copy = en.note;

const start = 'Buch für Anna.';
const fromPhone = 'Buch für Anna. Geschenkpapier.';
const fromMac = 'Buch für Anna. Gutschein für Tom.';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const field = (page: Page): Locator => page.getByRole('textbox', { name: copy.label });
const edit = (page: Page): Locator => page.getByRole('button', { name: copy.edit });

test('Abnahme M4: ohne Netz geschrieben, woanders geändert, nichts geht still verloren', async ({
  page: mac,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(90_000);
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const task = await tasks.create({
    owner: user.id,
    title: 'Geschenke besorgen',
    status: 'open',
    availability: 'available',
    note: start,
  });
  const stored = async () => String((await tasks.getOne(task.id)).note);
  const phoneContext = await browser.newContext({
    baseURL,
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const shot = (name: string, page: Page) =>
    page.screenshot({
      path: `${shots}/${info.project.name}-m4-${name}.png`,
      animations: 'disabled',
    });

  try {
    const phone = await phoneContext.newPage();
    for (const page of [mac, phone]) {
      await signIn(page, email, password);
      await page.goto(`/tasks/${task.id}`);
      await expect(page.getByText(start)).toBeVisible();
    }
    // Without the network neither the checklist nor the fonts could still load.
    await expect(phone.getByRole('button', { name: en.checklist.add })).toBeVisible();
    await phone.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(
      await phone.evaluate(() => [...document.fonts].some(({ status }) => status === 'loading')),
    ).toBe(false);

    await test.step('Handy ohne Netz: „Not saved“, der Text bleibt stehen', async () => {
      await phoneContext.setOffline(true);
      await edit(phone).click();
      await field(phone).fill(fromPhone);
      await field(phone).blur();
      // A request without an answer counts as failed after 15 seconds.
      await expect(
        phone.getByRole('status').filter({ hasText: new RegExp(`^${copy.notSaved}$`) }),
      ).toBeVisible({ timeout: 20_000 });
      await expect(phone.getByText(fromPhone)).toBeVisible();
      await shot('phone-not-saved', phone);
      expect(await stored()).toBe(start);
    });

    await test.step('Mac: dieselbe Note ändern', async () => {
      await edit(mac).click();
      await field(mac).fill(fromMac);
      await field(mac).press('Tab');
      await expect.poll(stored).toBe(fromMac);
    });

    await test.step('Handy wieder im Netz: fragt nach und überschreibt nichts', async () => {
      await phoneContext.setOffline(false);
      await edit(phone).click();
      await field(phone).blur();
      await expect(phone.getByText(copy.conflict)).toBeVisible();
      await expect(phone.getByText(fromPhone)).toBeVisible();
      await expect(phone.getByText(fromMac)).toBeVisible();
      expect(await stored()).toBe(fromMac);
      await shot('phone-conflict', phone);

      await phone.getByRole('button', { name: copy.keepOwn }).click();
      await expect(phone.getByText(copy.conflict)).toHaveCount(0);
      await expect.poll(stored).toBe(fromPhone);
    });

    await test.step('Mac: nach dem Neuladen gilt die gewählte Fassung', async () => {
      await mac.reload();
      await expect(mac.getByText(fromPhone)).toBeVisible();
    });
  } finally {
    await phoneContext.close();
    await tasks.update(task.id, { deleted_at: new Date().toISOString() });
  }
});
