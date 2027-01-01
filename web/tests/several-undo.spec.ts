/// <reference lib="dom" />

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import PocketBase, { type RecordModel } from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

/**
 * #138: mehrere Undo gleichzeitig und ein angefangener Titel in New task, gegen den echten Server. Zeiten und
 * Sonderfälle stehen in ToastBar.test.tsx, taskToasts.test.tsx und CaptureDialog.test.tsx. Das Wegwischen
 * selbst prüft dieser Ablauf nicht.
 */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

let pb: PocketBase;
const isPhone = (info: TestInfo) => info.project.name.includes('phone');
const openTasks = () =>
  pb
    .collection('tasks')
    .getFullList({ filter: 'status = "open" && deleted_at = ""', sort: 'title' });
const openTitles = async () => (await openTasks()).map(({ title }) => title as string);

async function emptyInbox(): Promise<void> {
  for (const { id } of await openTasks()) {
    // Deleted, not completed: a repeating task would leave its next one behind.
    await pb.collection('tasks').update(id, { deleted_at: new Date().toISOString() });
  }
}

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  await emptyInbox();
});
test.afterEach(emptyInbox);

const newTask = (title: string, fields: Record<string, unknown> = {}): Promise<RecordModel> =>
  pb.collection('tasks').create({
    owner: pb.authStore.record?.id,
    title,
    status: 'open',
    availability: 'available',
    ...fields,
  });

/** Without the picture of one that is just leaving. */
const toasts = (scope: Page | Locator): Locator =>
  scope.getByRole('status').locator('.toast:not([inert])');
const undoOf = (scope: Page | Locator, text: string): Locator =>
  toasts(scope).filter({ hasText: text }).getByRole('button', { name: en.toast.undo, exact: true });
/** Is the whole title to be seen, and does it stand below its message or behind it? */
async function placeOf(toast: Locator, message: string, title: string) {
  const first = toast.getByText(message, { exact: true });
  const second = toast.getByText(title, { exact: true });
  const text = await first.boundingBox();
  const shown = await second.boundingBox();
  const whole = await second.evaluate(
    (element) => element.scrollWidth <= Math.ceil(element.getBoundingClientRect().width),
  );
  return { whole, below: (shown?.y ?? 0) >= (text?.y ?? 0) + (text?.height ?? 0) - 1 };
}
const row = (page: Page, title: string): Locator =>
  page
    .locator('section[aria-labelledby="inbox-heading"] .task-row:not([inert])')
    .filter({ hasText: title });

test('drei Tasks schnell abgehakt: jedes Undo holt genau seine zurück, die älteste zuerst', async ({
  page,
}, info) => {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const titles = ['Altglas wegbringen', 'Miete überweisen', 'Zahnarzt anrufen'] as const;
  const [glass, rent, dentist] = titles;
  await newTask(glass);
  await newTask(rent, { due_date: today });
  await newTask(dentist);
  const repeating = (await openTasks()).find(({ title }) => title === rent);
  await pb.collection('tasks').update(repeating?.id ?? '', { repeat: 'monthly' });
  await signIn(page, email, password);

  for (const title of titles) {
    await row(page, title)
      .getByRole('button', { name: en.task.completeTask(title), exact: true })
      .click();
  }
  await expect(toasts(page)).toHaveText(titles.map((title) => new RegExp(title)));
  // The next one of the repeating task is there now.
  await expect.poll(openTitles).toEqual([rent]);
  const [next] = await openTasks();
  expect(next?.id).not.toBe(repeating?.id);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-138-three-undo.png` });
  // The next date leaves no room for the title on the phone: there it gets a line of its own.
  const nextDue = new Date(`${String(next?.due_date).slice(0, 10)}T12:00:00Z`);
  const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' });
  expect(
    await placeOf(toasts(page).nth(1), en.toast.completedNext(date.format(nextDue)), rent),
  ).toEqual({ whole: true, below: isPhone(info) });
  expect(await placeOf(toasts(page).first(), en.toast.completed, glass)).toEqual({
    whole: true,
    below: false,
  });

  // Open messages are in nobody's way: N or the round button, and Esc.
  const dialog = page.getByRole('dialog', { name: en.capture.title });
  if (isPhone(info)) await page.getByRole('button', { name: en.capture.open }).click();
  else await page.keyboard.press('n');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await undoOf(page, glass).click();
  await expect(toasts(page)).toHaveText([rent, dentist].map((title) => new RegExp(title)));
  await expect(row(page, glass)).toHaveCount(1);
  await expect.poll(openTitles).toEqual([glass, rent]);
  await undoOf(page, rent).click();
  await expect(toasts(page)).toHaveText([new RegExp(dentist)]);
  // Exactly the old one is back, and its next one is gone.
  await expect
    .poll(async () => (await openTasks()).find(({ title }) => title === rent)?.id)
    .toBe(repeating?.id);
  await expect.poll(openTitles).toEqual([glass, rent]);
  await undoOf(page, dentist).click();
  await expect(toasts(page)).toHaveCount(0);
  await expect.poll(openTitles).toEqual([...titles]);

  await page.reload();
  for (const title of titles) await expect(row(page, title)).toHaveCount(1);
  expect(await openTitles()).toEqual([...titles]);
});

test('Meldungen: Jede geht an ihrem Platz hinaus, und ein langer Titel bleibt am PC schmal', async ({
  page,
}, info) => {
  const long = `Angebot ${'für den Umbau der alten Werkstatt '.repeat(6)}`.trim();
  const titles = ['Altglas wegbringen', long, 'Zahnarzt anrufen'] as const;
  for (const title of titles) await newTask(title);
  await signIn(page, email, password);
  for (const title of titles) {
    await row(page, title)
      .getByRole('button', { name: en.task.completeTask(title), exact: true })
      .click();
  }
  await expect(toasts(page)).toHaveCount(3);
  await atRest(page);
  const placeIn = async (toast: Locator) => (await toast.boundingBox())!;
  const [glass, offer, dentist] = await Promise.all(
    [0, 1, 2].map((n) => placeIn(toasts(page).nth(n))),
  );
  const viewport = page.viewportSize()!;
  // Shortened long before it reaches the sidebar or the edge of the window.
  if (!isPhone(info)) expect(offer.width).toBeLessThan(600);
  expect(offer.x + offer.width).toBeLessThan(viewport.width);

  // Slow enough to look at it on the way.
  await page.addStyleTag({
    content:
      ':root { --duration-toast-out: 60s; --duration-toast-move: 60s; --toast-offset: 0px; }',
  });
  await undoOf(page, 'Angebot').click();
  await expect(toasts(page)).toHaveCount(2);
  const leaving = page.getByRole('status').locator('.toast[inert]');
  await expect(leaving).toHaveCount(1);
  const expectSame = (now: typeof offer, before: typeof offer) => {
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(now[side] - before[side]), side).toBeLessThan(2);
    }
  };
  expectSame(await placeIn(leaving), offer);
  // The one above is only setting out for its new place, the one below stays.
  expectSame(await placeIn(toasts(page).first()), glass);
  expectSame(await placeIn(toasts(page).last()), dentist);
});

test('Context sheet wächst um drei Meldungen und verdeckt nichts', async ({ page }, info) => {
  test.skip(!isPhone(info), 'Das Context sheet gibt es nur im Handy-Format.');
  const title = 'Umzug planen';
  const task = await newTask(title);
  const long = 'Helfer gefragt: Anna und Ben kommen um neun,\nder Rest meldet sich bis Freitag';
  const texts = ['Kartons bestellt', long, 'Transporter gebucht'];
  for (const [index, text] of texts.entries()) {
    await pb.collection('progress_updates').create({
      owner: pb.authStore.record?.id,
      task: task.id,
      text,
      written_at: `2026-12-2${index} 10:00:00.000Z`,
    });
  }
  const copy = en.progressUpdates;
  await signIn(page, email, password);
  await page.getByRole('link', { name: title, exact: true }).click();
  await page.getByRole('button', { name: en.inspector.title, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: en.inspector.title });
  await sheet.getByRole('button', { name: /^Progress updates / }).click();
  const entries = sheet.getByRole('list', { name: copy.title }).getByRole('listitem');
  await expect(entries).toHaveCount(3);

  for (const left of [2, 1, 0]) {
    await entries.first().getByRole('button', { name: copy.more }).click();
    await page
      .getByRole('dialog', { name: copy.more })
      .getByRole('button', { name: en.task.delete })
      .click();
    await expect(entries).toHaveCount(left);
    await expect(toasts(sheet)).toHaveCount(3 - left);
  }
  await atRest(page);
  // Each one says what was deleted, on a line of its own; a long text is cut and makes no message taller.
  for (const [index, text] of [...texts].reverse().entries()) {
    const place = await placeOf(toasts(sheet).nth(index), en.toast.progressUpdateDeleted, text);
    expect(place).toEqual({ whole: text !== long, below: true });
  }
  const heights = await toasts(sheet).evaluateAll((all) =>
    all.map((toast) => Math.round(toast.getBoundingClientRect().height)),
  );
  expect(new Set(heights).size).toBe(1);

  // To the very end: nothing of the sheet stays behind the messages, and every Undo can be reached.
  await sheet.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  const edges = await sheet.evaluate((element) => {
    const box = (part: Element) => part.getBoundingClientRect();
    const messages = [...element.querySelectorAll('.toast:not([inert])')].map(box);
    return {
      content: box(element.querySelector('.task-context-content')!).bottom,
      messages: messages.map(({ top, bottom }) => ({ top, bottom })),
      sheet: box(element).bottom,
      screen: window.innerHeight,
    };
  });
  let above = edges.content;
  for (const { top, bottom } of edges.messages) {
    expect(top).toBeGreaterThanOrEqual(above - 0.5);
    above = bottom;
  }
  expect(above).toBeLessThanOrEqual(Math.min(edges.sheet, edges.screen) + 0.5);
  await page.screenshot({ path: `${shots}/${info.project.name}-138-context-sheet.png` });

  for (const left of [2, 1, 0]) {
    await toasts(sheet).first().getByRole('button', { name: en.toast.undo, exact: true }).click();
    await expect(toasts(sheet)).toHaveCount(left);
    await expect(entries).toHaveCount(3 - left);
  }
  await expect(entries.locator('p')).toHaveText([...texts].reverse());
});

test('New task: Ein angefangener Titel steht beim nächsten Öffnen wieder da, bis die App neu lädt', async ({
  page,
}, info) => {
  await signIn(page, email, password);
  const dialog = page.getByRole('dialog', { name: en.capture.title });
  const field = dialog.getByLabel(en.capture.field);
  const open = async () => {
    if (isPhone(info)) await page.getByRole('button', { name: en.capture.open }).click();
    else await page.keyboard.press('n');
    await expect(field).toBeFocused();
  };

  await open();
  await field.fill('Angebot prü');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await open();
  await expect(field).toHaveValue('Angebot prü');
  await field.press('End');
  await field.pressSequentially('fen');
  await page.mouse.click(5, 5);
  await expect(dialog).toHaveCount(0);
  await open();
  await expect(field).toHaveValue('Angebot prüfen');
  await field.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(row(page, 'Angebot prüfen')).toHaveCount(1);
  await open();
  await expect(field).toHaveValue('');

  // Kept for the session only, not on the device.
  await field.fill('Nur kurz notiert');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(row(page, 'Angebot prüfen')).toHaveCount(1);
  await open();
  await expect(field).toHaveValue('');
  await page.keyboard.press('Escape');
  expect(await openTitles()).toEqual(['Angebot prüfen']);
});
