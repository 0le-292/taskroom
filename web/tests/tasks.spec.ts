import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { en } from '../src/i18n/en';
import { visit } from './requests';
import { signIn } from './sign-in';

/**
 * M1.2: Erfassen, Umbenennen, Erledigen mit Undo, Done list, Trash (Spec M1, User Stories 5–24),
 * am PC und im Handy-Format. Alle Tests teilen einen Nutzer; jede Task bekommt einen eindeutigen
 * Titel, und nach jedem Test wird die Inbox wieder geleert (für „Inbox zero“ in foundation.spec).
 */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const isPhone = (info: TestInfo) => info.project.name.includes('phone');
let serial = 0;
const unique = (info: TestInfo, title: string) => `${title} ${info.project.name}-${++serial}`;

const sidebar = (page: Page) => page.getByRole('navigation', { name: en.inbox.title });
const inboxRow = (page: Page, title: string) =>
  sidebar(page)
    .locator('section[aria-labelledby="inbox-heading"] > ul')
    .getByRole('link', { name: title, exact: true });

async function capture(page: Page, info: TestInfo, title: string): Promise<void> {
  if (isPhone(info)) {
    await page.getByRole('button', { name: en.capture.open }).click();
  } else {
    await page.keyboard.press('n');
  }
  const field = page.getByLabel(en.capture.field);
  await field.fill(title);
  await field.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(inboxRow(page, title)).toBeVisible();
}

async function openTask(page: Page, title: string): Promise<void> {
  await sidebar(page).getByRole('link', { name: title, exact: true }).click();
  await expect(page.getByRole('button', { name: en.task.rename(title) })).toHaveText(title);
}

async function backToStart(page: Page, info: TestInfo): Promise<void> {
  if (isPhone(info)) {
    await page.getByRole('link', { name: en.task.back }).click();
  }
}

// Inbox für den nächsten Test leeren: offene Tasks über die Schnittstelle erledigen.
test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    const auth = JSON.parse(localStorage.getItem('pocketbase_auth') ?? '{}') as { token?: string };
    if (!auth.token) {
      return;
    }
    const headers = { Authorization: auth.token, 'content-type': 'application/json' };
    const filter = encodeURIComponent('status = "open" && deleted_at = ""');
    const res = await fetch(`/api/collections/tasks/records?perPage=500&filter=${filter}`, {
      headers,
    });
    const { items } = (await res.json()) as { items: { id: string }[] };
    for (const item of items) {
      await fetch(`/api/collections/tasks/records/${item.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'done' }),
      });
    }
  });
});

test('erfassen, umbenennen, abhaken, rückgängig, aus der Done list zurückholen', async ({
  page,
}, info) => {
  const shot = (name: string) =>
    page.screenshot({ path: `${shots}/${info.project.name}-${name}.png` });
  const title = unique(info, 'Wocheneinkauf erledigen');
  const renamed = unique(info, 'Wocheneinkauf Rewe');

  await signIn(page, email, password);
  await capture(page, info, title);
  await shot('4-inbox');

  // Nach dem Neuladen ist die Task noch da (Server, nicht nur die Anzeige).
  await page.reload();
  await openTask(page, title);
  await shot('5-task-view');

  await page.getByRole('button', { name: en.task.rename(title) }).click();
  const input = page.getByRole('textbox', { name: en.task.rename(title) });
  await input.fill(renamed);
  await input.press('Enter');
  await expect(page.getByRole('button', { name: en.task.rename(renamed) })).toHaveText(renamed);

  await page.getByRole('button', { name: en.task.complete, exact: true }).click();
  await expect(page.getByRole('status')).toContainText(en.toast.completed);
  // Undo after leaving the Task. feedback.spec.ts covers Undo during the check.
  await expect(page).toHaveURL('/');
  await shot('6-completed-undo');
  await page.getByRole('button', { name: en.toast.undo }).click();
  await expect(inboxRow(page, renamed)).toBeVisible();

  // Erneut abhaken, in der Done list öffnen, Reopen.
  await openTask(page, renamed);
  await page.getByRole('button', { name: en.task.complete, exact: true }).click();
  await expect(inboxRow(page, renamed)).toHaveCount(0);
  await sidebar(page).getByRole('button', { name: en.doneList.title }).click();
  await openTask(page, renamed);
  await expect(page.getByRole('button', { name: en.task.reopen, exact: true })).toBeVisible();
  await shot('7-done-task');
  await page.getByRole('button', { name: en.task.reopen, exact: true }).click();
  await expect(page.getByRole('button', { name: en.task.complete, exact: true })).toBeVisible();

  // Nach erneutem Laden genau eine offene Task mit dem neuen Titel.
  await page.reload();
  await backToStart(page, info);
  await expect(inboxRow(page, renamed)).toHaveCount(1);
  await expect(inboxRow(page, title)).toHaveCount(0);
});

test('Undo an A lässt die Umbenennung von B stehen', async ({ page }, info) => {
  const a = unique(info, 'A');
  const b = unique(info, 'B');
  const bRenamed = unique(info, 'B neu');

  await signIn(page, email, password);
  await capture(page, info, a);
  await capture(page, info, b);

  await sidebar(page)
    .getByRole('button', { name: en.task.completeTask(a) })
    .click();
  await expect(page.getByRole('status')).toContainText(en.toast.completed);

  await openTask(page, b);
  await page.getByRole('button', { name: en.task.rename(b) }).click();
  const input = page.getByRole('textbox', { name: en.task.rename(b) });
  await input.fill(bRenamed);
  await input.press('Enter');
  await expect(page.getByRole('button', { name: en.task.rename(bRenamed) })).toHaveText(bRenamed);

  await page.getByRole('button', { name: en.toast.undo }).click();
  await backToStart(page, info);
  await expect(inboxRow(page, a)).toBeVisible();

  await page.reload();
  await expect(inboxRow(page, a)).toHaveCount(1);
  await expect(inboxRow(page, bRenamed)).toHaveCount(1);
});

test('löschen mit Undo, Trash, Restore', async ({ page }, info) => {
  const shot = (name: string) =>
    page.screenshot({ path: `${shots}/${info.project.name}-${name}.png` });
  const title = unique(info, 'Kartons besorgen');
  const deleteRole = info.project.name.includes('phone') ? 'button' : 'menuitem';

  await signIn(page, email, password);
  await capture(page, info, title);

  await openTask(page, title);
  await page.getByRole('button', { name: en.task.more }).click();
  await page.getByRole(deleteRole, { name: en.task.delete, exact: true }).click();
  await expect(page.getByRole('status')).toContainText(en.toast.deleted);
  await expect(inboxRow(page, title)).toHaveCount(0);
  await page.getByRole('button', { name: en.toast.undo }).click();
  await expect(inboxRow(page, title)).toBeVisible();

  await openTask(page, title);
  await page.getByRole('button', { name: en.task.more }).click();
  await page.getByRole(deleteRole, { name: en.task.delete, exact: true }).click();
  await expect(inboxRow(page, title)).toHaveCount(0);

  await page.getByRole('button', { name: en.appMenu.open }).click();
  await page.getByRole(deleteRole, { name: en.appMenu.trash }).click();
  await expect(page.getByRole('heading', { name: en.trash.title })).toBeVisible();
  const item = page.getByRole('main').getByRole('listitem').filter({ hasText: title });
  await expect(item).toContainText(/Deleted \d\d\.\d\d\.\d{4} · removed on \d\d\.\d\d\.\d{4}/);
  await shot('8-trash');

  await item.getByRole('button', { name: en.trash.restore }).click();
  await expect(item).toHaveCount(0);
  await visit(page, '/');
  await expect(inboxRow(page, title)).toHaveCount(1);
});

test('Erfassen nach Netzfehler erneut senden ergibt genau eine Task', async ({ page }, info) => {
  const title = unique(info, 'Flugmodus');
  await signIn(page, email, password);

  // Der Server speichert, die Antwort geht aber verloren.
  let lose = true;
  await page.route('**/api/collections/tasks/records', async (route) => {
    if (route.request().method() === 'POST' && lose) {
      lose = false;
      await route.fetch();
      await route.abort('internetdisconnected');
      return;
    }
    await route.fallback();
  });

  if (isPhone(info)) {
    await page.getByRole('button', { name: en.capture.open }).click();
  } else {
    await page.keyboard.press('n');
  }
  const field = page.getByLabel(en.capture.field);
  await field.fill(title);
  await field.press('Enter');
  await expect(page.getByRole('alert')).toHaveText(en.capture.notSaved);
  await expect(field).toHaveValue(title);
  await page.screenshot({ path: `${shots}/${info.project.name}-9-not-saved.png` });

  await field.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.reload();
  await expect(inboxRow(page, title)).toHaveCount(1);
});

test('New task lässt sich abbrechen und mit Add task speichern', async ({ page }, info) => {
  await signIn(page, email, password);
  const title = unique(info, 'Werkzeug sortieren');
  const open = page.getByRole('button', { name: en.capture.open, exact: true });
  const dialog = page.getByRole('dialog', { name: en.capture.title });
  const field = dialog.getByLabel(en.capture.field);
  const submit = dialog.getByRole('button', { name: en.capture.submit });
  await open.click();
  await expect(field).toBeFocused();
  await expect(submit).toBeDisabled();
  await field.fill(title);
  await dialog.getByRole('button', { name: en.capture.cancel }).click();
  await expect(dialog).toHaveCount(0);
  await open.click();
  await expect(field).toHaveValue('');
  await field.fill(title);
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(inboxRow(page, title)).toHaveCount(1);
});

test('App menu folgt den Pfeiltasten und gibt den Fokus zurück', async ({ page }, info) => {
  await signIn(page, email, password);
  const menu = page.getByRole('button', { name: en.appMenu.open });
  await menu.press('Enter');
  if (isPhone(info)) {
    const sheet = page.getByRole('dialog', { name: en.appMenu.title });
    await expect(sheet.getByRole('button', { name: en.move.close })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(sheet.getByRole('button', { name: en.allDone.title })).toBeFocused();
  } else {
    await expect(page.getByRole('menuitem', { name: en.allDone.title })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const trash = page.getByRole('menuitem', { name: en.appMenu.trash });
    await expect(trash).toBeFocused();
    await expect(trash).toHaveCSS('outline-style', 'solid');
  }
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
});

test('Eine späte Antwort schließt keinen neuen Entwurf', async ({ page }, info) => {
  await signIn(page, email, password);
  const title = unique(info, 'Erster Auftrag');
  const open = page.getByRole('button', { name: en.capture.open, exact: true });
  const field = page.getByLabel(en.capture.field);
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/collections/tasks/records', async (route) => {
    if (route.request().method() === 'POST') await released;
    await route.fallback();
  });
  await open.click();
  await field.fill(title);
  await field.press('Enter');
  await expect(page.getByRole('button', { name: en.capture.submit, exact: true })).toBeDisabled();
  await page.getByRole('button', { name: en.capture.cancel, exact: true }).click();
  await open.click();
  await field.fill('Zweiter Auftrag');
  release();
  await expect(inboxRow(page, title)).toHaveCount(1);
  await expect(field).toHaveValue('Zweiter Auftrag');
  await field.press('Escape');
});
