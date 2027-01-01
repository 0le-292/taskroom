/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { newPhoneContext } from './phone';
import { signIn } from './sign-in';
import { shortDate } from './short-date';

/**
 * Abnahme-Szenarien 1 bis 4 aus der Spec M3 als ein zusammenhängender Ablauf: der PC legt an, ein
 * zweites, getrennt angemeldetes Gerät im Handy-Format macht weiter, der PC sieht das Ergebnis.
 * Die Einzelheiten je Funktion prüfen die Tests zu #29 bis #32. Klickliste: docs/abnahme/m3.md.
 */
const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

const moving = 'Umzug planen';
const shopping = 'Wocheneinkauf erledigen';
const parcel = 'Paket abholen';
const note = 'Schlüsselübergabe um 10 Uhr. Kartons nach Zimmern beschriften.';
const sorted = ['Transporter reservieren', 'Kartons packen', 'Strom ummelden'];
const update = 'Transporter ist reserviert. Abholung ab 8 Uhr.';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

/** `2026-12-31` plus Tage, deutsch: `02.01.2027`. */
function germanDay(day: string, plus: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + plus);
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

const row = (page: Page, title: string): Locator =>
  page.locator('.sidebar .task-row').filter({ hasText: title });
const checklist = (page: Page): Locator => page.getByRole('region', { name: en.checklist.title });
const items = (page: Page): Locator => checklist(page).getByRole('listitem');
const status = (page: Page): Locator => page.locator('.task-status .status-pill:visible');

async function capture(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: en.capture.open }).click();
  const field = page.getByRole('dialog').getByLabel(en.capture.field);
  await field.fill(title);
  await field.press('Enter');
  await expect(row(page, title)).toBeVisible();
}

test('Abnahme M3: am PC anlegen, am Handy weitermachen, am PC wiederfinden', async ({
  page: pc,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(60_000);
  const pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const phoneContext = await newPhoneContext(browser, info);
  /** Der gespeicherte Stand; die Anzeige ist der Antwort des Servers voraus. */
  async function stored(): Promise<{ title: string; done: boolean }[]> {
    const open = pb.filter('title = {:title} && deleted_at = ""', { title: moving });
    const { id } = await pb.collection('tasks').getFirstListItem(open);
    const records = await pb.collection('checklist_items').getFullList({
      filter: pb.filter('task = {:id}', { id }),
      sort: 'position,created,id',
    });
    return records.map(({ title, done }) => ({ title: String(title), done: Boolean(done) }));
  }
  const shot = (page: Page, name: string) =>
    page.screenshot({
      path: `${shots}/${info.project.name}-34-${name}.png`,
      animations: 'disabled',
    });

  try {
    await signIn(pc, email, password);
    for (const title of [parcel, shopping, moving]) await capture(pc, title);

    await test.step('1 · PC: Note, Checklist, umsortieren, Due date', async () => {
      await row(pc, moving).getByRole('link').click();
      await pc.getByRole('button', { name: en.note.add }).click();
      await pc.getByRole('textbox', { name: en.note.label }).fill(note);
      await pc.getByRole('button', { name: en.checklist.add }).click();
      const add = checklist(pc).getByRole('textbox', { name: en.checklist.addItem, exact: true });
      for (const title of ['Kartons packen', 'Strom ummelden', 'Transporter reservieren']) {
        await add.fill(title);
        await add.press('Enter');
        await expect(items(pc).filter({ hasText: title })).toBeVisible();
      }

      await items(pc).last().hover();
      const grip = checklist(pc).getByRole('button', {
        name: en.checklist.reorder('Transporter reservieren'),
      });
      const from = (await grip.boundingBox())!;
      const first = (await items(pc).first().boundingBox())!;
      await pc.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await pc.mouse.down();
      await pc.mouse.move(from.x + from.width / 2, first.y + 4, { steps: 5 });
      await pc.mouse.up();
      await expect(items(pc)).toHaveText(sorted);
      await expect.poll(stored).toEqual(sorted.map((title) => ({ title, done: false })));

      const inspector = pc.getByRole('complementary', { name: en.inspector.title });
      await inspector.getByRole('button', { name: en.details.title, exact: true }).click();
      await inspector.getByRole('button', { name: en.dueDate.field, exact: true }).click();
      await pc
        .getByRole('region', { name: en.dueDate.field, exact: true })
        .getByRole('button', { name: en.move.tomorrow, exact: true })
        .click();
      await expect(row(pc, moving).locator('.progress-bar')).toHaveAccessibleName('0 of 3');
      await expect(row(pc, moving).locator('time')).toHaveText(/^[A-Z][a-z]{2} \d{2}\.\d{2}\.$/);
    });

    const phone = await phoneContext.newPage();
    await test.step('2 · Handy: abhaken, In progress, Progress update', async () => {
      await signIn(phone, email, password);
      await row(phone, moving).getByRole('link').click();
      await expect(phone.getByText(note)).toBeVisible();
      await expect(items(phone)).toHaveText(sorted);
      await expect(status(phone)).toHaveText(en.task.open);
      await checklist(phone).getByRole('checkbox', { name: 'Transporter reservieren' }).click();
      await expect(status(phone)).toHaveText(en.task.inProgress);
      await shot(phone, 'phone-task');
      await phone.getByRole('link', { name: en.task.back }).click();
      await expect(row(phone, moving).locator('.progress-bar')).toHaveAccessibleName('1 of 3');
      await shot(phone, 'phone-inbox');

      await row(phone, moving).getByRole('link').click();
      for (const title of sorted.slice(1)) {
        await checklist(phone).getByRole('checkbox', { name: title }).click();
      }
      await expect(checklist(phone).locator('.checklist-count')).toHaveText('3 of 3');
      await expect(status(phone)).toHaveText(en.task.inProgress);
      await expect.poll(stored).toEqual(sorted.map((title) => ({ title, done: true })));

      await phone.getByRole('button', { name: en.inspector.title, exact: true }).click();
      const sheet = phone.getByRole('dialog', { name: en.inspector.title });
      await sheet.getByRole('button', { name: en.progressUpdates.count('0') }).click();
      await sheet.getByRole('textbox', { name: en.progressUpdates.add, exact: true }).fill(update);
      await sheet.getByRole('button', { name: en.progressUpdates.add, exact: true }).click();
      await expect(sheet.getByRole('listitem').filter({ hasText: update })).toBeVisible();
      await shot(phone, 'phone-context');
      await sheet.getByRole('button', { name: en.move.close }).click();
      await phone.getByRole('link', { name: en.task.back }).click();
      await expect(row(phone, moving).locator('.progress-bar')).toHaveAccessibleName('3 of 3');
    });

    await test.step('3 · Handy: die einfache Task bleibt schlicht', async () => {
      await expect(row(phone, shopping).locator('time, .progress-bar')).toHaveCount(0);
      await row(phone, shopping).getByRole('link').click();
      await expect(phone.getByRole('button', { name: en.note.add })).toBeVisible();
      await expect(phone.getByRole('button', { name: en.checklist.add })).toBeVisible();
      await expect(checklist(phone)).toHaveCount(0);
      await expect(status(phone)).toHaveText(en.task.open);
      await shot(phone, 'phone-simple-task');
    });

    await test.step('PC: nach dem Neuladen steht dort der Stand vom Handy', async () => {
      await pc.reload();
      await expect(checklist(pc).locator('.checklist-count')).toHaveText('3 of 3');
      await expect(status(pc)).toHaveText(en.task.inProgress);
      await pc.getByRole('button', { name: en.progressUpdates.count('1') }).click();
      await expect(pc.getByText(update)).toBeVisible();
      await shot(pc, 'pc-task');
    });

    await test.step('4 · PC: zurückgestellt nur bis zum Due date', async () => {
      // On weekends „Next week“ may fall before the Due date; ten days are always after it.
      const date = (await pc.request.get('/api/health')).headers().date ?? '';
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
        new Date(date),
      );
      const due = germanDay(today, 2);
      const dueDay = due.split('.').reverse().join('-');
      await row(pc, parcel).getByRole('link').click();
      const inspector = pc.getByRole('complementary', { name: en.inspector.title });
      await inspector.getByRole('button', { name: en.details.title, exact: true }).click();
      await inspector.getByRole('button', { name: en.dueDate.field, exact: true }).click();
      const dueMenu = pc.getByRole('region', { name: en.dueDate.field, exact: true });
      await dueMenu.getByRole('button', { name: en.move.pickDate, exact: true }).click();
      const dueField = dueMenu.getByRole('textbox', { name: en.move.pickDate });
      await dueField.fill(due);
      await dueField.press('Enter');
      await expect(row(pc, parcel)).toContainText(
        en.dueDate.upcoming(new Date(dueDay), shortDate(dueDay, new Date(date))),
      );

      await pc.getByRole('button', { name: en.move.title, exact: true }).click();
      const move = pc.getByRole('region', { name: en.move.title });
      await move.getByRole('button', { name: en.move.pickDate }).click();
      await move.getByRole('textbox', { name: en.move.pickDate }).fill(germanDay(today, 10));
      await move.getByRole('button', { name: en.move.snooze, exact: true }).click();
      const snoozed = pc.getByRole('region', { name: en.move.snoozed, exact: true });
      await snoozed.getByRole('button', { name: /^Snoozed \d+$/ }).click();
      await expect(snoozed.getByRole('listitem').filter({ hasText: parcel })).toContainText(
        en.move.until(shortDate(dueDay, new Date(date))),
      );
      await shot(pc, 'pc-snoozed');
    });
  } finally {
    await phoneContext.close();
    const tasks = pb.collection('tasks');
    for (const title of [moving, shopping, parcel]) {
      const filter = pb.filter('title = {:title} && deleted_at = ""', { title });
      for (const { id } of await tasks.getFullList({ filter })) {
        await tasks.update(id, { deleted_at: new Date().toISOString() });
      }
    }
  }
});
