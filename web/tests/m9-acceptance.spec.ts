import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { newPhoneContext } from './phone';
import { requestsDone, visit } from './requests';
import { signIn } from './sign-in';

/**
 * Abnahme M9 als ein Ablauf auf zwei getrennt angemeldeten Geräten: TEPs mit Verlauf und Pause, der Haken im Knopf
 * Complete, eine monatliche Task und zuletzt die nächsten Tage mit gestellter Uhr. Klickliste: docs/abnahme/m9.md.
 */
const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

const stretch = 'Dehnen';
const read = '10 Minuten lesen';
const tidy = 'Schreibtisch aufräumen';
const windows = 'Fenster putzen';
const flowers = 'Blumen umtopfen';
const rent = 'Miete überweisen';

const DAY_MS = 24 * 60 * 60 * 1000;
const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
/** `YYYY-MM-DD` */
const berlinDay = (date: Date) => date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const german = (day: string) => day.split('-').reverse().join('.');

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const inbox = (page: Page) => page.locator('section[aria-labelledby="inbox-heading"]');
const inboxTask = (page: Page, title: string) =>
  inbox(page).locator('.task-row:not([inert])').filter({ hasText: title });
const opened = (page: Page, title: string) => button(page, en.task.rename(title));

const tepRow = (page: Page, title: string) =>
  page.locator('.tep-row').filter({ has: page.getByText(title, { exact: true }) });
const tepCheck = (page: Page, title: string) =>
  page.getByRole('checkbox', { name: title, exact: true });
/** The squares as a screen reader gets them. */
const expectHistory = (page: Page, title: string, done: number, due: number) =>
  expect(tepRow(page, title).locator('.tep-toggle [role="img"]')).toHaveAttribute(
    'aria-label',
    en.teps.summary(done, due),
  );
const openTeps = (page: Page) => page.locator('a[href="/teps"]').click();
async function expectOpenTeps(page: Page, count: number) {
  const badge = page.locator('a[href="/teps"] .count');
  await (count === 0 ? expect(badge).toHaveCount(0) : expect(badge).toHaveText(String(count)));
}

async function capture(page: Page, title: string) {
  await button(page, en.capture.open).click();
  const dialog = page.getByTestId('capture');
  await dialog.getByLabel(en.capture.field).fill(title);
  await button(dialog, en.capture.submit).click();
  await expect(dialog).toHaveCount(0);
  await expect(inboxTask(page, title)).toBeVisible();
}

const openTask = async (page: Page, title: string) => {
  await inboxTask(page, title).getByRole('link').click();
  await expect(opened(page, title)).toBeVisible();
};

/** With the clock held, so that a slow machine cannot miss the check. */
async function expectCheckBeforeLeaving(page: Page, title: string) {
  const complete = button(page, en.task.complete);
  await atRest(page);
  const before = await complete.boundingBox();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await complete.click();
  await expect(complete.locator('svg')).toBeVisible();
  await expect(opened(page, title)).toBeVisible();
  expect(await complete.boundingBox()).toEqual(before);
  await page.clock.runFor(800);
  await expect(opened(page, title)).toHaveCount(0);
  await page.clock.resume();
}

async function openSnoozed(page: Page) {
  const group = page.getByRole('region', { name: en.move.snoozed, exact: true });
  const toggle = group.locator('.task-group-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  return group;
}

test('Abnahme M9: TEPs, Complete und eine monatliche Task auf zwei Geräten', async ({
  page: pc,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(90_000);

  const pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const teps = pb.collection('teps');
  const today = berlinDay(new Date());
  const weekdayIndex = (new Date(today).getUTCDay() + 6) % 7;
  const weekday = weekdays[weekdayIndex];
  const inThreeDays = weekdays[(weekdayIndex + 3) % 7];
  const rentTasks = () =>
    tasks.getFullList({
      filter: pb.filter('title = {:title} && deleted_at = ""', { title: rent }),
      sort: 'created',
    });
  const phoneContext = await newPhoneContext(browser, info);
  const shot = async (page: Page, name: string) => {
    if (page === pc) await page.mouse.move(5, 5);
    await requestsDone(page);
    await atRest(page);
    await page.screenshot({ path: `${shots}/${info.project.name}-129-${name}.png` });
  };

  try {
    const phone = await phoneContext.newPage();
    for (const device of [pc, phone]) {
      await device.clock.install();
      await signIn(device, email, password);
    }

    await test.step('1 · PC: TEPs anlegen und abhaken, das Handy zeigt dasselbe', async () => {
      await openTeps(pc);
      for (const title of [stretch, read, tidy]) {
        await button(pc, en.teps.create).click();
        const dialog = pc.getByTestId('tep-dialog');
        await dialog.getByLabel(en.teps.field).fill(title);
        if (title === stretch) {
          await button(dialog, en.teps.weekdays[weekday]).click();
          await button(dialog, en.teps.weekdays[inThreeDays]).click();
          await shot(pc, 'pc-tep-dialog');
        }
        await button(dialog, en.projects.save).click();
        await expect(dialog).toHaveCount(0);
        await expect(tepRow(pc, title)).toBeVisible();
      }
      await expectOpenTeps(pc, 3);
      await expectOpenTeps(phone, 3);

      await tepCheck(pc, stretch).click();
      await expect(tepCheck(pc, stretch)).toBeChecked();
      await expectHistory(pc, stretch, 1, 1);
      await expectOpenTeps(pc, 2);
      await expectOpenTeps(phone, 2);
      await openTeps(phone);
      await expect(tepCheck(phone, stretch)).toBeChecked();
      await expect(tepCheck(phone, read)).not.toBeChecked();
    });

    await test.step('2 · Handy: abhaken und wieder zurück, am PC pausieren', async () => {
      await tepCheck(phone, read).click();
      await expect(tepCheck(pc, read)).toBeChecked();
      await tepCheck(phone, tidy).click();
      await expectOpenTeps(pc, 0);
      await tepCheck(phone, read).click();
      await expect(tepCheck(pc, read)).not.toBeChecked();
      await expectOpenTeps(pc, 1);
      await tepCheck(phone, read).click();
      await expectOpenTeps(pc, 0);

      await button(pc, en.projects.actions(tidy)).click();
      await pc.getByRole('menuitem', { name: en.teps.pause, exact: true }).click();
      await expect(pc.locator('.teps-content > .tep-list').getByText(tidy)).toHaveCount(0);
      await expect(phone.locator('.teps-content > .tep-list').getByText(tidy)).toHaveCount(0);
      await shot(phone, 'phone-teps');

      // What the widget gets: only TEPs that are running, each with its last day done.
      const widget = await pb.send<{ teps: { title: string; last_done: string }[] }>(
        '/api/taskroom/widget',
        {},
      );
      expect(widget.teps.map(({ title, last_done }) => [title, last_done])).toEqual([
        [stretch, today],
        [read, today],
      ]);
      expect(
        await teps.getFirstListItem(pb.filter('title = {:title}', { title: tidy })),
      ).toMatchObject({ paused: true, done: [today] });
    });

    await test.step('3 · Complete: erst der Haken, dann die nächste Task oder der Startbildschirm', async () => {
      await visit(phone, '/');
      await capture(pc, windows);
      await capture(pc, flowers);
      await openTask(pc, flowers);
      await expectCheckBeforeLeaving(pc, flowers);
      await expect(opened(pc, windows)).toBeVisible();
      await expect(inboxTask(pc, flowers)).toHaveCount(0);
      await button(pc, en.toast.undo).click();
      await expect(inboxTask(pc, flowers)).toHaveCount(1);

      await visit(phone, '/');
      await openTask(phone, windows);
      await expectCheckBeforeLeaving(phone, windows);
      await expect(phone).toHaveURL('/');
      await expect(inboxTask(phone, windows)).toHaveCount(0);
      await button(phone, en.toast.undo).click();
      await expect(inboxTask(phone, windows)).toHaveCount(1);
    });

    await test.step('4 · Monatliche Task: genau eine neue, Undo nimmt sie wieder weg', async () => {
      await capture(pc, rent);
      await openTask(pc, rent);
      const inspector = pc.getByRole('complementary', { name: en.inspector.title });
      const details = button(inspector, en.details.title);
      if ((await details.getAttribute('aria-expanded')) === 'false') await details.click();
      await button(inspector, en.dueDate.field).click();
      await inspector.locator('.due-date-option').filter({ hasText: en.dueDate.today }).click();
      await button(inspector, en.repeat.field).click();
      await button(inspector, en.repeat.monthly).click();
      await expect(button(inspector, en.repeat.show)).toBeVisible();

      const [year, month, day] = today.split('-').map(Number) as [number, number, number];
      const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const next = new Date(Date.UTC(year, month, Math.min(day, lastDay)))
        .toISOString()
        .slice(0, 10);
      const completed = en.toast.completedNext(german(next));

      await visit(phone, '/');
      await button(inboxTask(phone, rent), en.task.completeTask(rent)).click();
      await expect(phone.getByText(completed)).toBeVisible();
      for (const device of [phone, pc]) {
        await expect((await openSnoozed(device)).getByText(rent, { exact: true })).toBeVisible();
        await expect(inboxTask(device, rent)).toHaveCount(0);
      }
      expect(await rentTasks()).toMatchObject([
        { status: 'done', repeat: '' },
        { status: 'open', repeat: 'monthly', due_date: next, availability: 'snoozed' },
      ]);

      await button(phone, en.toast.undo).click();
      for (const device of [phone, pc]) await expect(inboxTask(device, rent)).toHaveCount(1);
      expect(await rentTasks()).toMatchObject([
        { status: 'open', repeat: 'monthly', due_date: today },
      ]);

      await openTask(pc, rent);
      await expectCheckBeforeLeaving(pc, rent);
      await expect(pc.getByText(completed)).toBeVisible();
      await expect((await openSnoozed(phone)).getByText(rent, { exact: true })).toBeVisible();
      await openSnoozed(pc);
      await shot(pc, 'pc-repeat');
      expect(await rentTasks()).toMatchObject([
        { status: 'done', repeat: '' },
        { status: 'open', repeat: 'monthly', due_date: next },
      ]);
    });

    await test.step('5 · PC: die nächsten Tage mit gestellter Uhr, das Fenster bleibt offen', async () => {
      await openTeps(pc);
      const start = await pc.evaluate(() => Date.now());
      const goTo = async (days: number) => {
        await pc.clock.setSystemTime(start + days * DAY_MS);
        await pc.clock.fastForward(60_000);
      };
      await expectHistory(pc, stretch, 1, 1);

      await goTo(1);
      await expect(tepRow(pc, stretch).getByText(en.teps.notToday)).toBeVisible();
      await expect(tepCheck(pc, stretch)).toHaveCount(0);
      await expectHistory(pc, stretch, 1, 1);
      await expect(tepCheck(pc, read)).not.toBeChecked();
      await expectHistory(pc, read, 1, 2);
      await expectOpenTeps(pc, 1);

      // The server goes by its own day and accepts neither yesterday nor tomorrow.
      await tepCheck(pc, read).click();
      await expect(tepRow(pc, read).getByRole('alert')).toHaveText(en.teps.outdated);
      await expect(tepCheck(pc, read)).not.toBeChecked();

      await goTo(3);
      await expect(tepCheck(pc, stretch)).not.toBeChecked();
      await expectOpenTeps(pc, 2);

      await goTo(4);
      await expect(tepRow(pc, read).getByRole('alert')).toHaveCount(0);
      await expect(tepCheck(pc, stretch)).toHaveCount(0);
      await expectHistory(pc, stretch, 1, 2);
      await expectHistory(pc, read, 1, 5);
      await pc.getByRole('button', { name: en.teps.paused }).click();
      await expect(tepCheck(pc, tidy)).toHaveCount(0);
      await expectHistory(pc, tidy, 1, 1);
      await shot(pc, 'pc-teps');
      expect(
        await teps.getFirstListItem(pb.filter('title = {:title}', { title: read })),
      ).toMatchObject({ done: [today] });
    });
  } finally {
    await phoneContext.close();
    for (const title of [stretch, read, tidy]) {
      for (const { id } of await teps.getFullList({
        filter: pb.filter('title = {:title}', { title }),
      })) {
        await teps.delete(id);
      }
    }
    for (const title of [windows, flowers, rent]) {
      const filter = pb.filter('title = {:title} && deleted_at = ""', { title });
      for (const { id } of await tasks.getFullList({ filter })) {
        await tasks.update(id, { deleted_at: new Date().toISOString() });
      }
    }
  }
});
