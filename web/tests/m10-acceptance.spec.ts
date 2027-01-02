import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { newPhoneContext } from './phone';
import { requestsDone, visit } from './requests';
import { shortDate } from './short-date';
import { signIn } from './sign-in';

/**
 * Abnahme M10 als ein Ablauf auf zwei getrennt angemeldeten Geräten: in der Timeline planen, am Handy ansehen, auf der Matrix
 * verteilen, der erste Tag mit gestellter Uhr, zuletzt die Timeline löschen. Klickliste: docs/abnahme/m10.md.
 */
const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

const workshop = 'Werkstatt';
const plan = 'Plan';
const priorities = 'Prioritäten';
const floor = 'Boden streichen';
const cables = 'Kabel verlegen';
const inventory = 'Inventarliste schreiben';
const lamps = 'Lampen anbringen';

const texts = en.timeline;
const tools = en.boards.tools;
const { do_first, plan: planned } = en.boards.quadrants;

const DAY_MS = 24 * 60 * 60 * 1000;
/** `YYYY-MM-DD` */
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
/** A day of next week, 0 is its Monday. Always in the future, and shown by every view. */
const nextWeek = (weekday: number) =>
  addDays(today, 7 - ((new Date(today).getUTCDay() + 6) % 7) + weekday);

interface Task {
  id: string;
  title: string;
  availability: string;
  snooze_date: string;
}
type PeriodDays = Record<'starts_on' | 'ends_on', string>;

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const taskLink = (scope: Locator, title: string) =>
  scope.getByRole('link').filter({ has: scope.page().getByText(title, { exact: true }) });
const inboxTask = (page: Page, title: string) =>
  page
    .locator('section[aria-labelledby="inbox-heading"] .task-row:not([inert])')
    .filter({ hasText: title });
const tab = (page: Page, name: string) => page.getByRole('main').getByRole('tab', { name });
const panel = (page: Page) => page.getByRole('main').getByRole('tabpanel');
const view = (page: Page, name: keyof typeof texts.views) => button(panel(page), texts.views[name]);

async function openWorkshop(page: Page) {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^Projects/ })
    .click();
  await taskLink(page.getByRole('main'), workshop).click();
  await expect(page.getByRole('main').getByRole('heading', { name: workshop })).toBeVisible();
}

/** Chooses an entry of the menu `+` and names the new tool. */
async function addTool(page: Page, tool: 'timeline' | 'matrix', name: string) {
  await button(page.getByRole('main'), en.boards.addTool).click();
  await page.getByRole('menuitem', { name: tools[tool].name, exact: true }).click();
  const field = page.getByRole('dialog').getByRole('textbox', { name: tools[tool].nameField });
  await field.fill(name);
  await field.press('Enter');
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
}

async function snoozedRow(page: Page, title: string) {
  const group = page.getByRole('region', { name: en.move.snoozed, exact: true });
  const toggle = group.locator('.task-group-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  return group.locator('.task-row').filter({ hasText: title });
}

/** The middle, or another place from its left to its right edge. */
const pointIn = async (locator: Locator, across = 0.5) => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('not visible');
  return { x: box.x + box.width * across, y: box.y + box.height / 2 };
};

/** Takes it to the middle of a day in the Calendar and releases it there. */
async function dragToDay(page: Page, start: Locator, day: string, across?: number) {
  await atRest(page);
  const from = await pointIn(start, across);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const to = await pointIn(panel(page).locator(`[data-day="${day}"]`));
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await expect(page.locator('.timeline-drag-tip')).toBeVisible();
  await page.mouse.up();
}

test('Abnahme M10: Timeline und Matrix auf zwei Geräten', async ({
  page: pc,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(90_000);

  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const project = await projects.create({
    owner: user.id,
    name: workshop,
    area: 'side_projects',
    color: 'orange',
  });
  const mine = () =>
    tasks.getFullList<Task>({
      filter: pb.filter('project = {:project} && deleted_at = ""', { project: project.id }),
      sort: 'created',
    });
  const read = async (title: string) => (await mine()).find((task) => task.title === title);
  /** Where the server has it: availability, snooze date, first and last day. */
  const state = async (title: string) => {
    const task = await read(title);
    const [period] = await pb
      .collection('periods')
      .getFullList<PeriodDays>({ filter: pb.filter('task = {:task}', { task: task?.id }) });
    return [task?.availability, task?.snooze_date, period?.starts_on, period?.ends_on];
  };
  const phoneContext = await newPhoneContext(browser, info);
  const shot = async (page: Page, name: string) => {
    if (page === pc) await page.mouse.move(5, 5);
    await requestsDone(page);
    await atRest(page);
    await page.screenshot({ path: `${shots}/${info.project.name}-145-${name}.png` });
  };
  const bar = async (title: string) =>
    panel(pc).locator(`.calendar-bar[data-bar="${(await read(title))?.id}"]`);
  /** The newest message; earlier ones may still offer their own Undo (#138). */
  const undo = (text: string) =>
    button(pc.locator('.toast:not([inert])', { hasText: text }).last(), en.toast.undo).click();

  try {
    for (const title of [floor, cables, inventory]) {
      await tasks.create({
        owner: user.id,
        project: project.id,
        title,
        status: 'open',
        availability: 'available',
      });
    }
    const phone = await phoneContext.newPage();
    for (const device of [pc, phone]) {
      await device.clock.install();
      await signIn(device, email, password);
    }
    await openWorkshop(pc);
    /** Board, Matrix and Timeline follow the other device at once. The Inbox reads again when Taskroom is opened. */
    const reopenOnPhone = () => visit(phone, '/');

    await test.step('1 · PC: Timeline anlegen, eine Task auf drei Tage planen, alle Ansichten', async () => {
      await addTool(pc, 'timeline', plan);
      const waiting = panel(pc).getByRole('region', { name: texts.notScheduled });
      await expect(waiting.getByRole('link')).toHaveText([floor, cables, inventory]);

      await dragToDay(pc, taskLink(waiting, floor), nextWeek(0));
      await expect(waiting.getByRole('link')).toHaveText([cables, inventory]);
      await dragToDay(pc, (await bar(floor)).locator('[data-edge="end"]'), nextWeek(2));
      await expect.poll(() => state(floor)).toEqual(['available', '', nextWeek(0), nextWeek(2)]);
      // What stands in the Inbox stays there.
      await expect(inboxTask(pc, floor)).toHaveCount(1);

      for (const name of ['weeks', 'agenda', 'calendar'] as const) {
        await view(pc, name).click();
        await expect(panel(pc).getByRole('link', { name: new RegExp(`^${floor}`) })).toBeVisible();
      }
    });

    await test.step('2 · PC: neue Task über freie Tage, sie bleibt bis zum Beginn Snoozed', async () => {
      await dragToDay(pc, panel(pc).locator(`[data-day="${nextWeek(3)}"]`), nextWeek(4));
      const dialog = pc.getByRole('dialog', { name: texts.newTask });
      await expect(dialog).toContainText(texts.staysOut);
      await dialog.getByRole('textbox').fill(lamps);
      await button(dialog, texts.save).click();
      await expect(dialog).toHaveCount(0);
      const until = (day: string) => en.move.until(shortDate(day));
      const expectReturn = async (day: string) => {
        await reopenOnPhone();
        for (const device of [pc, phone]) {
          await expect(await snoozedRow(device, lamps)).toContainText(until(day));
          await expect(inboxTask(device, lamps)).toHaveCount(0);
        }
      };
      await expectReturn(nextWeek(3));

      // Taken at its first day, two days further on.
      await dragToDay(pc, await bar(lamps), nextWeek(5), 0.25);
      await expect
        .poll(() => state(lamps))
        .toEqual(['snoozed', nextWeek(5), nextWeek(5), nextWeek(6)]);
      await expectReturn(nextWeek(5));
      await undo(shortDate(nextWeek(5)));
      await expectReturn(nextWeek(3));
      expect(await state(lamps)).toEqual(['snoozed', nextWeek(3), nextWeek(3), nextWeek(4)]);

      // A start of today brings it back at once, and Undo takes it out again.
      await dragToDay(pc, (await bar(lamps)).locator('[data-edge="start"]'), today);
      await expect(inboxTask(pc, lamps)).toHaveCount(1);
      await reopenOnPhone();
      await expect(inboxTask(phone, lamps)).toHaveCount(1);
      await undo(en.toast.planReturned);
      await expectReturn(nextWeek(3));
      await shot(pc, 'pc-calendar');
    });

    await test.step('3 · Handy: dieselbe Timeline in drei Ansichten, nur zum Ansehen', async () => {
      await openWorkshop(phone);
      await tab(phone, plan).click();
      await expect(view(phone, 'agenda')).toHaveAttribute('aria-pressed', 'true');
      for (const name of ['agenda', 'calendar', 'weeks'] as const) {
        await view(phone, name).click();
        await expect(
          panel(phone).getByRole('link', { name: new RegExp(`^${lamps}`) }),
        ).toBeVisible();
        await expect(button(panel(phone), texts.newTask)).toHaveCount(0);
        await shot(phone, `phone-${name}`);
      }
      await panel(phone)
        .getByRole('link', { name: new RegExp(`^${lamps}`) })
        .click();
      await expect(phone.getByRole('heading', { name: en.task.rename(lamps) })).toBeVisible();
      await phone.getByRole('link', { name: en.task.back }).click();
      await expect(view(phone, 'weeks')).toHaveAttribute('aria-pressed', 'true');
    });

    await test.step('4 · Matrix am PC, am Handy in der Inbox abhaken', async () => {
      await addTool(pc, 'matrix', priorities);
      const quadrant = (name: string) => panel(pc).getByRole('region', { name, exact: true });
      for (const [name, title] of [
        [do_first, floor],
        [do_first, cables],
        [planned, lamps],
      ] as const) {
        await button(quadrant(name), en.projects.addTask).click();
        await quadrant(name).getByPlaceholder(en.boards.newOrExisting).fill(title);
        await button(quadrant(name), title).click();
        await expect(taskLink(quadrant(name), title)).toBeVisible();
      }
      await pc.keyboard.press('Escape');
      await taskLink(quadrant(do_first), cables).dragTo(
        quadrant(planned).getByRole('heading', { name: planned }),
      );
      await expect(taskLink(quadrant(planned), cables)).toBeVisible();
      // A quadrant changes nothing about the task.
      expect(await state(lamps)).toEqual(['snoozed', nextWeek(3), nextWeek(3), nextWeek(4)]);
      await shot(pc, 'pc-matrix');

      await visit(phone, '/');
      await button(inboxTask(phone, floor), en.task.completeTask(floor)).click();
      await expect(taskLink(panel(pc), floor)).toHaveCount(0);
      await expect(taskLink(quadrant(planned), lamps)).toBeVisible();
      await tab(pc, plan).click();
      await expect(await bar(floor)).toHaveAttribute('data-tone', 'done');
    });

    await test.step('5 · Der erste Tag mit gestellter Uhr: beide Fenster bleiben offen', async () => {
      const lampsBar = await bar(lamps);
      await expect(lampsBar).toHaveAttribute('data-tone', 'light');
      const days = (Date.parse(nextWeek(3)) - Date.parse(today)) / DAY_MS;
      for (const device of [pc, phone]) {
        await device.clock.setSystemTime((await device.evaluate(() => Date.now())) + days * DAY_MS);
        await device.clock.fastForward(60_000);
      }
      await expect(panel(pc).locator(`[data-day="${nextWeek(3)}"]`)).toHaveAttribute(
        'data-today',
        'true',
      );
      // The server goes by its own clock. What it does at midnight is fixed by TestPlannedTaskReturnsOnItsFirstDay.
      const id = (await read(lamps))?.id ?? '';
      await tasks.update(id, { availability: 'available' });
      // While something is Snoozed, the open Inbox looks again 30 seconds after the last answer. That one must be in.
      await requestsDone(phone);
      await phone.clock.fastForward(30_000);
      for (const device of [pc, phone]) {
        await expect(inboxTask(device, lamps)).toHaveCount(1);
        await expect(
          device.getByRole('region', { name: en.move.snoozed, exact: true }).getByText(lamps),
        ).toHaveCount(0);
      }
      await expect(lampsBar).toHaveAttribute('data-tone', 'strong');
      await view(pc, 'agenda').click();
      await expect(
        taskLink(panel(pc).getByRole('region', { name: texts.thisWeek }), lamps),
      ).toBeVisible();
      await tab(pc, priorities).click();
      await expect(
        taskLink(panel(pc).getByRole('region', { name: planned, exact: true }), lamps),
      ).toBeVisible();
    });

    await test.step('6 · PC: Timeline löschen, Undo, noch einmal löschen, keine Task geht verloren', async () => {
      const before = await mine();
      const deleteTimeline = async () => {
        await tab(pc, plan).click();
        await button(pc.getByRole('main'), tools.timeline.actions(plan)).click();
        await pc.getByRole('menuitem', { name: tools.timeline.delete, exact: true }).click();
        await button(pc.getByRole('dialog'), en.task.delete).click();
        await expect(tab(pc, plan)).toHaveCount(0);
      };
      await openWorkshop(phone);
      await expect(tab(phone, plan)).toBeVisible();
      await deleteTimeline();
      await expect(tab(phone, plan)).toHaveCount(0);
      await button(pc, en.toast.undo).last().click();
      await expect(tab(phone, plan)).toBeVisible();
      await tab(pc, plan).click();
      await view(pc, 'calendar').click();
      await expect(await bar(lamps)).toBeVisible();

      await deleteTimeline();
      await expect(tab(phone, plan)).toHaveCount(0);
      expect(await mine()).toEqual(before);
      await tab(pc, en.boards.list).click();
      for (const title of [cables, inventory, lamps]) {
        await expect(taskLink(pc.locator('.project-task-list'), title)).toBeVisible();
      }
    });
  } finally {
    await phoneContext.close();
    for (const { id } of await tasks.getFullList({
      filter: pb.filter('project = {:project}', { project: project.id }),
    })) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await projects.delete(project.id);
  }
});
