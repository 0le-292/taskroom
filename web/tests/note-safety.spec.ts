import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase, { type RecordModel } from 'pocketbase';

import { en } from '../src/i18n/en';
import { visit } from './requests';
import { signIn } from './sign-in';

/** Eine Note geht nie ohne Hinweis verloren (Issue #44). `pb` ist das andere Gerät. */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const copy = en.note;

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

let pb: PocketBase;
let task: RecordModel;

const field = (page: Page): Locator => page.getByRole('textbox', { name: copy.label });
const edit = (page: Page): Locator => page.getByRole('button', { name: copy.edit });
const hint = (page: Page): Locator =>
  page.getByRole('status').filter({ hasText: new RegExp(`^${copy.notSaved}$`) });

async function saveElsewhere(note: string): Promise<void> {
  await pb.collection('tasks').update(task.id, { note });
}

async function stored(): Promise<string> {
  return (await pb.collection('tasks').getOne(task.id)).note as string;
}

test.beforeEach(async ({ baseURL, page }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  task = await pb.collection('tasks').create({
    owner: pb.authStore.record?.id,
    title: 'Plan the housewarming',
    status: 'open',
    availability: 'available',
    note: 'Invite the neighbours.',
  });
  await signIn(page, email, password);
  await visit(page, `/tasks/${task.id}`);
  await expect(edit(page)).toBeVisible();
});

test.afterEach(async () => {
  await pb.collection('tasks').update(task.id, { deleted_at: new Date().toISOString() });
});

test('Note öffnet mit dem neuesten Stand eines anderen Geräts', async ({ page }) => {
  await saveElsewhere('Invite the neighbours. Buy chairs.');
  await edit(page).click();
  await expect(field(page)).toHaveValue('Invite the neighbours. Buy chairs.');
  await field(page).press('ControlOrMeta+End');
  await field(page).pressSequentially(' And cups.');
  await expect.poll(stored).toBe('Invite the neighbours. Buy chairs. And cups.');
});

test('Note fragt nach, wenn sie während des Schreibens woanders geändert wurde', async ({
  page,
}, info) => {
  if (!info.project.name.includes('phone'))
    await page.setViewportSize({ width: 1440, height: 900 });
  const keep = page.getByRole('button', { name: copy.keepOwn });
  const take = page.getByRole('button', { name: copy.takeOther });
  const refreshed = page.waitForResponse(
    (response) => response.url().includes('/collections/tasks/records') && response.ok(),
  );
  await edit(page).click();
  await refreshed;

  await saveElsewhere('Written on the phone.');
  await field(page).fill('Written on the desktop.');
  await expect(page.getByText(copy.conflict)).toBeVisible();
  await expect(page.getByText('Written on the phone.')).toBeVisible();
  await expect(field(page)).toHaveValue('Written on the desktop.');
  await page.screenshot({ path: `${shots}/${info.project.name}-44-note-conflict.png` });

  // Typing on saves nothing before the choice.
  await field(page).fill('Written on the desktop, more.');
  await field(page).press('Tab');
  await expect(keep).toBeVisible();
  expect(await stored()).toBe('Written on the phone.');

  if (info.project.name.includes('phone')) {
    for (const button of [keep, take]) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }
  await keep.click();
  await expect(keep).toHaveCount(0);
  await expect.poll(stored).toBe('Written on the desktop, more.');

  // The other choice.
  const again = page.waitForResponse(
    (response) => response.url().includes('/collections/tasks/records') && response.ok(),
  );
  await edit(page).click();
  await again;
  await saveElsewhere('The phone wins.');
  await field(page).fill('Thrown away.');
  await take.click();
  await expect(take).toHaveCount(0);
  await expect(page.getByText('The phone wins.')).toBeVisible();
  await expect(page.getByText('Thrown away.')).toHaveCount(0);
  expect(await stored()).toBe('The phone wins.');
});

test('Note: zuletzt Getipptes übersteht sofortiges Neuladen und Verlassen', async ({ page }) => {
  const seen: string[] = [];
  const t0 = Date.now();
  page.on('request', (r) => {
    if (r.method() === 'PATCH') seen.push(`${Date.now() - t0} PATCH ${r.postData()}`);
  });
  page.on('response', async (r) => {
    if (!r.url().includes('/tasks/records')) return;
    const at = Date.now() - t0;
    const body = await r.text().catch(() => 'weg');
    seen.push(`${at} ${r.request().method()} ${r.status()} ${/"note":"[^"]*Typed[^"]*"/.exec(body)?.[0] ?? '-'}`);
  });
  test.info().annotations.push({ type: 'seen' });
  try {
  await edit(page).click();
  await field(page).fill('Typed right before the reload.');
  await page.reload();
  await expect.poll(stored).toBe('Typed right before the reload.');

  await expect(edit(page)).toBeVisible();
  await page.route('**/collections/tasks/records?**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => undefined);
  });
  await edit(page).click();
  await field(page).fill('Typed right before leaving.');
  await page.goto('about:blank');
  await expect.poll(stored).toBe('Typed right before leaving.');
    console.log('GUT ' + seen.join(' | '));
  } catch (error) { console.log('GESEHEN ' + seen.join(' | ')); throw error; }
});

test('Note: zuletzt Getipptes übersteht das Verlassen auch nach einem hängenden Versuch', async ({
  page,
}) => {
  // The first attempt never leaves the device and never gets an answer.
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    let held = false;
    window.fetch = (input, init) => {
      if (init?.method !== 'PATCH' || held) return send(input, init);
      held = true;
      document.documentElement.dataset.held = 'true';
      return new Promise<Response>(() => undefined);
    };
  });
  await edit(page).click();
  await field(page).fill('Stuck on the way.');
  await expect(page.locator('html')).toHaveAttribute('data-held', 'true');
  await field(page).fill('Stuck on the way. The last sentence.');
  await page.goto('about:blank');
  await expect.poll(stored).toBe('Stuck on the way. The last sentence.');
});

test('Note zeigt „Not saved“, wenn der Server nicht antwortet', async ({ page }) => {
  let silent = true;
  await page.route('**/api/collections/tasks/records/*', (route) =>
    // Neither answered nor aborted while silent.
    silent && route.request().method() === 'PATCH' ? undefined : route.fallback(),
  );
  await edit(page).click();
  await field(page).fill('Typed in the tunnel.');
  await expect(hint(page)).toHaveCount(0);
  await expect(hint(page)).toBeVisible({ timeout: 20_000 });
  await expect(field(page)).toHaveValue('Typed in the tunnel.');

  silent = false;
  await field(page).press('Tab');
  await expect(hint(page)).toHaveCount(0);
  await expect.poll(stored).toBe('Typed in the tunnel.');
});
