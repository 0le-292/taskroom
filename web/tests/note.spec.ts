import { expect, test, type Page, type Request } from '@playwright/test';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const taskRecord = '**/api/collections/tasks/records/*';
const notePatch = (request: Request): string | undefined =>
  request.method() === 'PATCH' ? (request.postDataJSON() as { note?: string }).note : undefined;

const moveTitle = 'Plan the move';
const addressTitle = 'Change address';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

async function captureAndOpen(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: en.capture.open }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox')).toHaveCount(1);
  await dialog.getByLabel(en.capture.field).fill(title);
  await dialog.getByLabel(en.capture.field).press('Enter');
  await page.getByRole('link', { name: title, exact: true }).click();
}

test.afterEach(async ({ page }) => {
  await page.evaluate(
    async (titles) => {
      const auth = JSON.parse(localStorage.getItem('pocketbase_auth') ?? '{}') as {
        token?: string;
      };
      if (!auth.token) return;
      const headers = { Authorization: auth.token, 'content-type': 'application/json' };
      const filter = encodeURIComponent(titles.map((title) => `title = "${title}"`).join(' || '));
      const response = await fetch(`/api/collections/tasks/records?filter=${filter}`, { headers });
      const { items } = (await response.json()) as { items: { id: string }[] };
      for (const { id } of items) {
        await fetch(`/api/collections/tasks/records/${id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: 'done' }),
        });
      }
    },
    [moveTitle, addressTitle],
  );
});

test('Note beim Tippen speichern, Links öffnen, leeren', async ({ page }, info) => {
  const url = 'https://example.com/umzug';
  const text = `Ask for boxes by Friday.  \nDirections: ${url}\n**Text stays plain**\n`;
  await signIn(page, email, password);
  await captureAndOpen(page, moveTitle);

  const add = page.getByRole('button', { name: en.note.add });
  const field = page.getByRole('textbox', { name: en.note.label });
  const edit = page.getByRole('button', { name: en.note.edit });
  await expect(add).toBeVisible();
  await expect(field).toHaveCount(0);
  await expect(page.getByRole('button', { name: en.checklist.add })).toBeVisible();
  await page.screenshot({ path: `${shots}/${info.project.name}-29-simple-task.png` });

  if (info.project.name.includes('phone')) {
    await atRest(page);
    const bounds = (await add.boundingBox())!;
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
  }
  await add.click();
  await expect(field).toBeFocused();
  await field.press('Tab');
  await expect(add).toBeVisible();

  await add.click();
  const initialHeight = (await field.boundingBox())!.height;
  const saved = page.waitForResponse(
    (response) => notePatch(response.request()) === text && response.ok(),
  );
  await field.fill(text);
  await expect.poll(async () => (await field.boundingBox())!.height).toBeGreaterThan(initialHeight);
  await saved;
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(text);

  await page.reload();
  const link = page.getByRole('link', { name: url });
  await expect(link).toHaveAttribute('href', url);
  await expect(page.getByText('**Text stays plain**', { exact: false })).toBeVisible();
  await page.screenshot({ path: `${shots}/${info.project.name}-29-note.png` });
  await page.context().route(url, (route) => route.fulfill({ body: 'Example' }));
  const popup = page.waitForEvent('popup');
  await link.click();
  const opened = await popup;
  await opened.waitForURL(url);
  await opened.close();

  await edit.click();
  await expect(field).toHaveValue(text);
  const cleared = page.waitForResponse(
    (response) => notePatch(response.request()) === '' && response.ok(),
  );
  await field.fill('');
  await field.press('Tab');
  await expect(add).toBeVisible();
  await cleared;
  await page.reload();
  await expect(add).toBeVisible();
});

test('Note bleibt bei Netzfehler erhalten', async ({ page }, info) => {
  await signIn(page, email, password);
  await captureAndOpen(page, addressTitle);

  await page.getByRole('button', { name: en.note.add }).click();
  const field = page.getByRole('textbox', { name: en.note.label });
  const hint = page.getByRole('status').filter({ hasText: new RegExp(`^${en.note.notSaved}$`) });
  let leaving = false;
  await page.route(taskRecord, async (route) => {
    if (notePatch(route.request()) === undefined) return route.fallback();
    // Blur retries the save before navigation. Fail that retry only once the note is off screen.
    if (leaving) await hint.waitFor({ state: 'detached' });
    await route.abort('internetdisconnected');
  });
  await field.fill('Adressänderung');
  await expect(hint).toBeVisible();
  await expect(field).toHaveValue('Adressänderung');

  leaving = true;
  if (info.project.name.includes('phone')) {
    await page.getByRole('link', { name: en.task.back }).click();
  } else {
    await page
      .getByRole('heading', { name: new RegExp(en.inbox.title) })
      .getByRole('link')
      .click();
  }
  // Ohne die Task auf dem Bildschirm meldet sich der gescheiterte Versuch am unteren Rand.
  await expect(page.getByText(en.toast.notSaved, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: addressTitle, exact: true }).click();
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: en.note.edit }).click();
  await expect(field).toHaveValue('Adressänderung');

  await page.unroute(taskRecord);
  await field.press('Tab');
  await expect(hint).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: en.note.edit }).click();
  await expect(field).toHaveValue('Adressänderung');
});

test('Note behält Klammern im Link und schützt das Ende bei voller Länge', async ({ page }) => {
  await signIn(page, email, password);
  await captureAndOpen(page, moveTitle);
  await page.getByRole('button', { name: en.note.add }).click();
  const field = page.getByRole('textbox', { name: en.note.label });
  const url = 'https://example.com/Plan_(Berlin)';
  await field.fill(`(${url}).`);
  await field.press('Tab');
  await expect(page.getByRole('link', { name: url })).toHaveAttribute('href', url);

  await page.getByRole('button', { name: en.note.edit }).click();
  const full = 'a'.repeat(19_999) + '🌍';
  const saved = page.waitForResponse(
    (response) => notePatch(response.request()) === full && response.ok(),
  );
  await field.fill(full);
  await saved;
  await field.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(0, 0));
  await field.press('x');
  await expect(page.getByText(en.note.tooLong(20_000))).toBeVisible();
  await expect(field).toHaveValue(full);
});
