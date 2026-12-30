/// <reference lib="dom" />

import { expect, test, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

/** Die Farbe, die der Browser für einen Design-Wert ausgibt. */
function tokenColor(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('span'));
    probe.style.color = `var(${name})`;
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, token);
}

test('Datumsfeld und gesperrte Einträge sehen aus wie in DESIGN.md 5 und 10', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const title = 'Return the library books';
  const task = await tasks.create({
    owner: user.id,
    title,
    status: 'open',
    availability: 'available',
    due_date: 'tomorrow',
  });
  const phone = info.project.name.includes('phone');

  try {
    await signIn(page, email, password);
    await page.getByRole('link', { name: new RegExp(title) }).click();
    if (phone) await page.getByRole('button', { name: en.inspector.title, exact: true }).click();
    const panel = page.getByRole(phone ? 'dialog' : 'complementary', { name: en.inspector.title });
    const details = panel.getByRole('button', { name: en.details.title, exact: true });
    await details.click();
    if (!phone) {
      await details.hover();
      await expect(details).toHaveCSS('color', await tokenColor(page, '--ink'));
    }
    await panel.getByRole('button', { name: en.dueDate.field, exact: true }).click();
    const choices = page.getByRole(phone ? 'dialog' : 'region', {
      name: en.dueDate.field,
      exact: true,
    });
    await choices.getByRole('button', { name: en.move.pickDate, exact: true }).click();
    const field = choices.getByRole('textbox', { name: en.move.pickDate });
    await expect(field).toBeVisible();

    const [line, lineStrong, accent, muted, faint] = await Promise.all(
      ['--line', '--line-strong', '--accent', '--ink-muted', '--ink-faint'].map((token) =>
        tokenColor(page, token),
      ),
    );
    await expect(field).toHaveCSS('border-top-color', lineStrong ?? '');
    expect(
      await field.evaluate((element) => getComputedStyle(element, '::placeholder').color),
    ).toBe(muted);
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-46-date-field.png` });
    if (!phone) {
      await field.hover();
      await expect(field).toHaveCSS('border-top-color', lineStrong ?? '');
    }
    await field.focus();
    await expect(field).toHaveCSS('border-top-color', accent ?? '');

    await field.fill('31.02.2099');
    await field.press('Enter');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveCSS('border-top-color', await tokenColor(page, '--danger'));

    // The server's answer is held back, so everything stays disabled until the test releases it.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**/api/collections/tasks/records/${task.id}`, async (route) => {
      if (route.request().method() === 'PATCH') await released;
      await route.fallback();
    });
    await field.fill('31.12.2099');
    await field.press('Enter');
    for (const name of [en.task.today, en.move.tomorrow, en.move.pickDate, en.dueDate.remove]) {
      const option = choices.getByRole('button', { name, exact: true });
      await expect(option).toBeDisabled();
      await expect(option).toHaveCSS('color', faint ?? '');
    }
    await expect(field).toHaveCSS('color', faint ?? '');
    await expect(field).toHaveCSS('border-top-color', line ?? '');
    const save = choices.getByRole('button', { name: en.dueDate.save, exact: true });
    await expect(save).toBeDisabled();
    if (!phone) await save.hover({ force: true });
    const calendar = choices.locator('.pick-date-calendar');
    for (const button of [save, calendar]) {
      await expect(button).toHaveCSS('color', faint ?? '');
      await expect(button).toHaveCSS('border-top-color', line ?? '');
    }
    if (phone) {
      const close = choices.getByRole('button', { name: en.move.close, exact: true });
      await expect(close).toHaveCSS('color', faint ?? '');
    }
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-46-disabled.png` });

    release();
    await expect(choices).toHaveCount(0);
  } finally {
    await tasks.update(task.id, { deleted_at: new Date().toISOString() });
  }
});
