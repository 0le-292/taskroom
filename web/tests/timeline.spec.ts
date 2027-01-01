/// <reference lib="dom" />

import { randomBytes } from 'node:crypto';

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { visit } from './requests';
import { shortDate } from './short-date';
import { signIn } from './sign-in';

/** Timeline (#143, Spec M10, Stories 6 bis 18). Was der Server mit Snoozed macht, prüfen server/m10_timeline_*_test.go. */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const phone = (info: TestInfo) => info.project.name.includes('phone');
const id = () => randomBytes(8).toString('hex').slice(0, 15);
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

interface Task {
  id: string;
  title: string;
  availability: string;
  snooze_date: string;
}

const texts = en.timeline;
const tool = en.boards.tools.timeline;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
const mondayOf = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
const date = (day: string) => shortDate(day);
const fullDate = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
/** A day of next week, 0 is its Monday. Always in the future, and shown by every view. */
const nextWeek = (weekday: number) => addDays(mondayOf(today), 7 + weekday);
const range = (from: string, to: string) =>
  from === to ? date(from) : `${from.slice(8)}.${from.slice(5, 7)}. – ${date(to)}`;

let pb: PocketBase;
let owner: string;
let project: string;
let timeline: string;

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  owner = record.id;
  const created = await pb
    .collection('projects')
    .create({ owner, name: 'Workshop', area: 'personal', color: 'blue' });
  project = created.id;
  timeline = id();
});

test.afterEach(async () => {
  const tasks = pb.collection('tasks');
  for (const task of await tasks.getFullList({
    filter: pb.filter('project = {:project}', { project }),
  })) {
    await tasks.update(task.id, { project: '', deleted_at: new Date().toISOString() });
  }
  await pb.collection('projects').delete(project);
});

async function createTimeline() {
  await pb.send('/api/taskroom/timelines', {
    method: 'POST',
    body: { id: timeline, project, name: 'Plan' },
  });
}

async function createTask(title: string, fields: Record<string, string> = {}): Promise<Task> {
  return pb
    .collection('tasks')
    .create<Task>({ owner, project, title, status: 'open', availability: 'available', ...fields });
}

async function plan(task: Task, starts_on: string, ends_on = starts_on) {
  await pb.send(`/api/taskroom/tasks/${task.id}/period`, {
    method: 'POST',
    body: { timeline, starts_on, ends_on },
  });
}

/** Presses `Undo` of the message with this text. */
async function undo(page: Page, text: string) {
  await page
    .getByRole('status')
    .locator('.toast:not([inert])', { hasText: text })
    .getByRole('button', { name: en.toast.undo, exact: true })
    .click();
}

const reload = (task: Task) => pb.collection('tasks').getOne<Task>(task.id);

/** First and last day on the server, `undefined` if the task is not planned. */
async function periodOf(task: Task): Promise<string[] | undefined> {
  const [period] = await pb
    .collection('periods')
    .getFullList<Record<'starts_on' | 'ends_on', string>>({ filter: `task = '${task.id}'` });
  return period && [period.starts_on, period.ends_on];
}

async function openTimeline(page: Page, view: keyof typeof texts.views): Promise<Locator> {
  await page.addInitScript(
    ([tab, name]) => {
      localStorage.setItem(tab, name);
    },
    [`taskroom.projectTab.${project}`, `timeline:${timeline}`] as const,
  );
  await signIn(page, email, password);
  await visit(page, `/projects/${project}`);
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('button', { name: texts.views[view], exact: true }).click();
  return panel;
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (!phone(info)) await page.mouse.move(5, 5);
  await atRest(page);
  await page.screenshot({ path: `${shots}/${info.project.name}-143-${name}.png` });
}

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not visible');
  return found;
};

/** The days above the bars in Weeks, and the cells of the Calendar. */
const dayCell = (panel: Locator, day: string) => panel.locator(`[data-day="${day}"]`);

test('creates, renames and deletes the only timeline of a project, with undo', async ({
  page,
}, info) => {
  const mobile = phone(info);
  const task = await createTask('Measure the walls');
  await signIn(page, email, password);
  await visit(page, `/projects/${project}`);
  const main = page.getByRole('main');
  const plus = main.getByRole('button', { name: en.boards.addTool });
  const entry = (name: string) =>
    page.getByRole(mobile ? 'button' : 'menuitem', { name, exact: true });

  await plus.click();
  await entry(tool.name).click();
  const name = page.getByLabel(tool.nameField);
  await expect(name).toHaveValue(tool.name);
  await name.fill('Plan');
  await page.getByRole('dialog').getByRole('button', { name: en.projects.save }).click();
  const tab = (title: string) => main.getByRole('tab', { name: title });
  await expect(tab('Plan')).toHaveAttribute('aria-selected', 'true');

  // The first view depends on the device. Every open task is there without adding it.
  const panel = page.getByRole('tabpanel');
  const view = (key: keyof typeof texts.views) =>
    panel.getByRole('button', { name: texts.views[key], exact: true });
  await expect(view(mobile ? 'agenda' : 'calendar')).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('heading', { name: texts.notScheduled })).toBeVisible();
  await expect(panel.getByRole('link', { name: task.title })).toBeVisible();

  // A project has only one.
  await plus.click();
  await expect(entry(en.boards.tools.matrix.name)).toBeVisible();
  await expect(entry(tool.name)).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The view stays chosen on this device.
  await view('weeks').click();
  await page.reload();
  await expect(view('weeks')).toHaveAttribute('aria-pressed', 'true');

  await main.getByRole('button', { name: tool.actions('Plan') }).click();
  await entry(tool.rename).click();
  await name.fill('Schedule');
  await page.getByRole('dialog').getByRole('button', { name: en.projects.save }).click();
  await main.getByRole('button', { name: tool.actions('Schedule') }).click();
  await entry(tool.delete).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(tool.deletePrompt)).toBeVisible();
  await dialog.getByRole('button', { name: en.task.delete, exact: true }).click();
  await expect(tab('Schedule')).toHaveCount(0);
  await expect(main.getByRole('link', { name: task.title })).toBeVisible();
  await page.getByRole('button', { name: en.toast.undo, exact: true }).click();
  await expect(tab('Schedule')).toBeVisible();
});

test('the days stand exactly above the bars', async ({ page }, info) => {
  await createTimeline();
  const first = await createTask('Paint the floor');
  const across = await createTask('Build shelves', { due_date: nextWeek(5) });
  const single = await createTask('Hang lamps');
  await plan(first, mondayOf(today), addDays(mondayOf(today), 2));
  await plan(across, addDays(mondayOf(today), 5), nextWeek(1));
  await plan(single, nextWeek(6));
  // Enough rows for a scroll bar, which must not move the bars away from their days.
  for (let n = 0; n < 12; n++) await createTask(`Later ${n}`);
  if (!phone(info)) await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openTimeline(page, 'weeks');

  async function measure() {
    for (const [task, from, to] of [
      [first, mondayOf(today), addDays(mondayOf(today), 2)],
      [across, addDays(mondayOf(today), 5), nextWeek(1)],
      [single, nextWeek(6), nextWeek(6)],
    ] as const) {
      const bar = await box(panel.locator(`[data-bar="${task.id}"]`));
      const start = await box(dayCell(panel, from));
      const end = await box(dayCell(panel, to));
      expect(Math.abs(bar.x - start.x), `start of ${task.title}`).toBeLessThanOrEqual(2);
      expect(
        Math.abs(bar.x + bar.width - end.x - end.width),
        `end of ${task.title}`,
      ).toBeLessThanOrEqual(2);
    }
    const flag = await box(panel.locator('.timeline-due > span'));
    const due = await box(dayCell(panel, nextWeek(5)));
    expect(Math.abs(flag.x + flag.width / 2 - due.x - due.width / 2)).toBeLessThanOrEqual(2);
  }
  await measure();
  if (phone(info)) return;
  for (const weeks of [2, 4] as const) {
    await panel.getByRole('button', { name: texts.ranges[weeks] }).click();
    await measure();
  }
  // With a task beside it there is less room.
  await panel.getByRole('link', { name: first.title }).click();
  await expect(page.getByRole('complementary', { name: first.title })).toBeVisible();
  await panel.getByRole('button', { name: texts.ranges[2] }).click();
  await measure();
});

test('shows days, warnings and states as text, and pages through the weeks', async ({
  page,
}, info) => {
  await createTimeline();
  const long = 'Measure every wall and every window of the workshop before anything gets ordered';
  const walls = await createTask(long, { due_date: nextWeek(1) });
  const shelves = await createTask('Build shelves');
  const lamps = await createTask('Hang lamps', {
    availability: 'snoozed',
    snooze_date: nextWeek(2),
  });
  const party = await createTask('Opening party');
  await createTask('Someday', { availability: 'waiting' });
  await plan(walls, nextWeek(0), nextWeek(3));
  await plan(shelves, nextWeek(2), nextWeek(4));
  await plan(lamps, nextWeek(4), nextWeek(5));
  await plan(party, addDays(today, 70));
  await pb.collection('blockers').create({ id: id(), owner, task: shelves.id, blocker: walls.id });
  await pb.collection('tasks').update(party.id, { due_date: addDays(today, 71) });

  const panel = await openTimeline(page, 'weeks');
  // Another row may name the task as its blocker.
  const row = (title: string) => panel.getByRole('link', { name: new RegExp('^' + title) });
  await expect(row(long)).toContainText(range(nextWeek(0), nextWeek(3)));
  await expect(row(long)).toContainText(texts.endsAfterDue(date(nextWeek(1))));
  const warning = row('Build shelves').locator('[data-warning]');
  await expect(warning).toHaveText(texts.startsBefore.join(long));
  // Only the title of the blocker is shortened, never the words or the days.
  const cut = warning.locator('.timeline-status-title');
  expect(await cut.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const ends = warning.getByText(texts.startsBefore[1]);
  const label = await box(row('Build shelves'));
  const words = await box(ends);
  expect(words.x + words.width).toBeLessThanOrEqual(label.x + label.width);
  await expect(row('Hang lamps')).toContainText(en.move.snoozed);
  await expect(row('Someday')).toContainText(en.move.waiting);
  await expect(panel.getByRole('heading', { name: texts.notScheduled })).toBeVisible();

  // A bar outside the picture can be reached from its row.
  const jump = panel.getByRole('button', { name: texts.goTo(date(addDays(today, 70))) });
  await jump.click();
  await expect(panel.locator(`[data-bar="${party.id}"]`)).toBeVisible();
  await expect(panel.getByRole('button', { name: texts.goTo(date(nextWeek(0))) })).toBeVisible();
  await panel.getByRole('button', { name: texts.today, exact: true }).click();
  await expect(jump).toBeVisible();

  // Nothing in the calendar lies on top of something else.
  await panel.getByRole('button', { name: texts.views.calendar }).click();
  const bars = panel.locator('.calendar-bar');
  await expect(bars.first()).toBeVisible();
  const boxes = await bars.evaluateAll((all) =>
    all.map((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1)) {
      const apart =
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      expect(apart, JSON.stringify([a, b])).toBe(true);
    }
  }
  await expect(panel.getByRole('link', { name: 'Hang lamps' })).toHaveAccessibleName(
    ['Hang lamps', range(nextWeek(4), nextWeek(5)), en.move.snoozed].join(', '),
  );

  await panel.getByRole('button', { name: texts.views.agenda }).click();
  const section = panel.getByRole('region', { name: texts.nextWeek });
  await expect(section.getByRole('link')).toHaveCount(3);
  await expect(section.getByRole('link', { name: 'Hang lamps' })).toContainText(texts.length(2));
  await expect(panel.getByRole('button', { name: texts.today, exact: true })).toHaveCount(0);

  for (const appearance of ['light', 'dark']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.appearance = value;
    }, appearance);
    for (const view of ['weeks', 'calendar', 'agenda'] as const) {
      await panel.getByRole('button', { name: texts.views[view] }).click();
      await screenshot(page, info, `${view}-${appearance}`);
    }
  }
});

test('a task that was done long ago keeps its bar, one without a bar does not appear', async ({
  page,
}) => {
  await createTimeline();
  const done = await createTask('Clear the room');
  const loose = await createTask('Order paint');
  await plan(done, addDays(mondayOf(today), 7), addDays(mondayOf(today), 9));
  for (const task of [done, loose]) {
    await pb.collection('tasks').update(task.id, { status: 'done' });
  }
  // Eight days later both have left the workset.
  await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400000));
  const panel = await openTimeline(page, 'weeks');
  await expect(panel.getByRole('link', { name: done.title })).toContainText(en.task.done);
  await expect(panel.locator(`[data-bar="${done.id}"]`)).toHaveAttribute('data-tone', 'done');
  await expect(panel.getByText(loose.title)).toHaveCount(0);
  await expect(panel.getByText(texts.noTasks)).toBeVisible();
});

test('follows another device and opens a task like a board does', async ({ page }, info) => {
  await createTimeline();
  const task = await createTask('Hang lamps');
  const panel = await openTimeline(page, 'weeks');
  const link = panel.getByRole('link', { name: task.title });
  await expect(link).not.toContainText(range(nextWeek(1), nextWeek(2)));
  await plan(task, nextWeek(1), nextWeek(2));
  await expect(link).toContainText(range(nextWeek(1), nextWeek(2)));

  await link.click();
  if (phone(info)) {
    await expect(page.getByRole('heading', { name: en.task.rename(task.title) })).toBeVisible();
    await page.getByRole('link', { name: en.task.back }).click();
    await expect(panel.getByRole('button', { name: texts.views.weeks })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(link).toBeVisible();
  } else {
    const side = page.getByRole('complementary', { name: task.title });
    await expect(side).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('Escape');
    await expect(side).toHaveCount(0);
    await expect(link).toBeFocused();
  }
});

test('shows start and end in the details, changes them on the PC only', async ({ page }, info) => {
  const mobile = phone(info);
  const task = await createTask('Order the lamps');
  await createTimeline();
  const panel = await openTimeline(page, 'weeks');
  await panel.getByRole('link', { name: new RegExp(`^${task.title}`) }).click();
  if (mobile) await page.getByRole('button', { name: en.inspector.title }).click();
  const details = mobile
    ? page.getByRole('dialog')
    : page.getByRole('complementary', { name: task.title });
  await details.getByRole('button', { name: en.details.title }).click();
  if (mobile) {
    await expect(details.getByText(texts.noDates)).toBeVisible();
    const fields = details.getByRole('group', { name: texts.dates });
    await expect(fields).toHaveCount(0);
    await plan(task, nextWeek(1), nextWeek(3));
    await expect(details.getByText(fullDate(nextWeek(1)))).toBeVisible();
    await expect(details.getByText(fullDate(nextWeek(3)))).toBeVisible();
    await expect(fields).toHaveCount(0);
    await screenshot(page, info, 'details');
    return;
  }

  // Only the keyboard, as this is the way without a mouse.
  const fields = details.getByRole('group', { name: texts.dates });
  await fields.getByRole('button', { name: texts.add, exact: true }).press('Enter');
  const form = details.getByRole('region', { name: texts.dates });
  const start = form.getByRole('textbox', { name: texts.start, exact: true });
  const end = form.getByRole('textbox', { name: texts.end, exact: true });
  await expect(start).toBeFocused();
  await expect(start).toHaveValue(fullDate(today));
  await start.fill(fullDate(nextWeek(1)));
  await expect(end).toHaveValue(fullDate(nextWeek(1)));
  await end.fill(fullDate(nextWeek(0)));
  await end.press('Enter');
  await expect(form.getByRole('alert')).toHaveText(texts.invalidDates);
  expect(await periodOf(task)).toBeUndefined();
  await end.fill(fullDate(nextWeek(2)));
  await end.press('Enter');
  const notice = page.getByRole('status');
  await expect(notice).toContainText(en.toast.planMoved(range(nextWeek(1), nextWeek(2))));
  await expect(panel).toContainText(range(nextWeek(1), nextWeek(2)));
  // In the Inbox it stays in the Inbox.
  expect((await reload(task)).availability).toBe('available');

  // A new start takes the end along, a new end leaves the start alone.
  const startRow = details.getByRole('button', { name: texts.start, exact: true });
  await expect(startRow).toHaveAccessibleDescription(fullDate(nextWeek(1)));
  await startRow.click();
  await start.fill(fullDate(nextWeek(3)));
  await expect(end).toHaveValue(fullDate(nextWeek(4)));
  await screenshot(page, info, 'details');
  await start.press('Enter');
  await expect.poll(() => periodOf(task)).toEqual([nextWeek(3), nextWeek(4)]);
  await details.getByRole('button', { name: texts.end, exact: true }).click();
  await expect(end).toBeFocused();
  await end.fill(fullDate(nextWeek(6)));
  await end.press('Enter');
  await expect.poll(() => periodOf(task)).toEqual([nextWeek(3), nextWeek(6)]);

  await details.getByRole('button', { name: texts.remove }).click();
  await expect(details.getByText(texts.noDates)).toBeVisible();
  await undo(page, en.toast.planRemoved);
  await expect.poll(() => periodOf(task)).toEqual([nextWeek(3), nextWeek(6)]);
  await expect(startRow).toHaveAccessibleDescription(fullDate(nextWeek(3)));

  // Not saved: the message says so, and the form keeps what was typed.
  await page.route('**/api/taskroom/tasks/*/period', (route) => route.abort());
  await startRow.click();
  await start.fill(fullDate(nextWeek(0)));
  await start.press('Enter');
  await expect(page.getByText(en.toast.notSaved)).toBeVisible();
  await expect(start).toHaveValue(fullDate(nextWeek(0)));
  await expect(panel).toContainText(range(nextWeek(3), nextWeek(6)));
});

test('Move offers to snooze a task until it starts', async ({ page }, info) => {
  const mobile = phone(info);
  const [later, now] = [await createTask('Fit the shelves'), await createTask('Sweep the floor')];
  await createTimeline();
  await plan(later, nextWeek(2), nextWeek(4));
  await plan(now, today);
  await signIn(page, email, password);
  const openMove = async (task: Task) => {
    await visit(page, `/tasks/${task.id}`);
    await page.getByRole('button', { name: en.move.title, exact: true }).click();
    return mobile
      ? page.getByTestId('move-sheet')
      : page.getByRole('region', { name: en.move.title, exact: true });
  };
  await expect((await openMove(now)).getByRole('button', { name: en.move.tomorrow })).toBeVisible();
  await expect(page.getByText(/Until it starts/)).toHaveCount(0);

  const choices = await openMove(later);
  await screenshot(page, info, 'until-it-starts');
  await choices
    .getByRole('button', { name: en.move.untilStart(fullDate(nextWeek(2))), exact: true })
    .click();
  await expect
    .poll(async () => {
      const { availability, snooze_date } = await reload(later);
      return [availability, snooze_date.slice(0, 10)];
    })
    .toEqual(['snoozed', nextWeek(2)]);
});
