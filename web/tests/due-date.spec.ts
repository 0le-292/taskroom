/// <reference lib="dom" />

import { expect, test, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { visit } from './requests';
import { signIn } from './sign-in';
import { shortDate } from './short-date';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const germanDate = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

async function openDetails(page: Page, phone: boolean) {
  const context = page.getByRole('button', { name: en.inspector.title, exact: true });
  const panel = page.getByRole(phone ? 'dialog' : 'complementary', { name: en.inspector.title });
  if (phone) {
    await expect(context).toBeVisible();
    expect((await context.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await context.click();
    await expect(panel).toBeVisible();
  }
  await panel.getByRole('button', { name: en.details.title, exact: true }).click();
  return {
    panel,
    trigger: panel.getByRole('button', { name: en.dueDate.field, exact: true }),
    choices: page.getByRole(phone ? 'dialog' : 'region', {
      name: en.dueDate.field,
      exact: true,
    }),
  };
}

test('Details: Fälligkeit setzen, wählen, erneut speichern und entfernen', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const projectName = 'Moving house';
  const project = await projects.create({ owner: user.id, name: projectName, area: 'personal' });
  const title = 'Book the moving van';
  const task = await tasks.create({
    owner: user.id,
    title,
    project: project.id,
    status: 'open',
    availability: 'available',
  });
  const laterTask = await tasks.create({
    owner: user.id,
    title: 'Pack the kitchen',
    status: 'open',
    availability: 'available',
  });
  const phone = info.project.name.includes('phone');

  try {
    await page.clock.install();
    await signIn(page, email, password);
    const inbox = page.locator('section[aria-labelledby="inbox-heading"] > ul');
    const row = inbox.getByRole('link', { name: new RegExp(title) });
    await expect(row).toBeVisible();
    const before = await inbox.locator('.task-row-content > .task-row-title').allTextContents();
    await row.click();
    if (phone) {
      await expect(page.getByRole('button', { name: en.inspector.title })).toBeVisible();
      await page.screenshot({ path: `${shots}/${info.project.name}-issue-30-action-bar.png` });
    }
    const { panel, trigger, choices } = await openDetails(page, phone);
    const details = panel.locator('.task-details');
    await expect(details.getByText(en.areaFilter.options.personal, { exact: true })).toBeVisible();
    await expect(details.getByText(projectName, { exact: true })).toBeVisible();
    await expect(details.getByRole('link', { name: projectName })).toHaveAttribute(
      'href',
      `/projects/${project.id}`,
    );
    await expect(trigger).toHaveText(new RegExp(en.dueDate.unset));

    await trigger.click();
    await expect(choices.getByRole('button', { name: en.task.today, exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(choices).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(panel).toBeVisible();

    await trigger.click();
    await choices.getByRole('button', { name: en.move.tomorrow, exact: true }).click();
    await expect(choices).toHaveCount(0);
    const tomorrow = await tasks.getOne(task.id);
    const tomorrowLabel = germanDate.format(new Date(String(tomorrow.due_date)));
    await expect(trigger.locator('time')).toHaveText(tomorrowLabel);
    await expect(trigger).toBeFocused();
    expect(tomorrow.inbox_at).toBe(task.inbox_at);
    if (!phone) {
      await expect(
        row.getByText(
          en.dueDate.upcoming(
            new Date(String(tomorrow.due_date)),
            shortDate(String(tomorrow.due_date)),
          ),
        ),
      ).toBeVisible();
    }
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-30-details.png` });

    await trigger.click();
    await expect(
      choices.getByRole('button', { name: en.move.tomorrow, exact: true }),
    ).toHaveAttribute('aria-current', 'true');
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-30-due-date-menu.png` });
    await choices.getByRole('button', { name: en.move.pickDate, exact: true }).click();
    const field = choices.getByRole('textbox', { name: en.move.pickDate });
    const calendar = choices.getByLabel(en.move.calendar);
    await expect(field).toBeVisible();
    const minimum = await calendar.getAttribute('min');
    if (!minimum) throw new Error('Missing earliest due date');

    await field.fill('31.02.2000');
    await field.press('Enter');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await field.fill('01.01.2000');
    await field.press('Enter');
    await expect(field).toHaveAttribute('aria-invalid', 'true');

    const updatePath = `**/api/collections/tasks/records/${task.id}`;
    await page.route(updatePath, (route) =>
      route.request().method() === 'PATCH' ? route.abort('internetdisconnected') : route.fallback(),
    );
    const todayLabel = germanDate.format(new Date(minimum));
    await field.fill(todayLabel);
    await field.press('Enter');
    await expect(choices.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(todayLabel);
    await page.keyboard.press('Escape');
    await expect(choices).toHaveCount(0);
    if (phone) {
      await panel.getByRole('button', { name: en.move.close }).click();
      await openDetails(page, phone);
    }
    await trigger.click();
    await expect(field).toHaveValue(todayLabel);
    await page.unroute(updatePath);
    await field.focus();
    await page.keyboard.press('Enter');
    await expect(choices).toHaveCount(0);
    await expect(trigger.locator('time')).toHaveText(todayLabel);

    await trigger.click();
    await choices.getByRole('button', { name: en.dueDate.remove, exact: true }).click();
    await expect(trigger).toHaveText(new RegExp(en.dueDate.unset));
    expect((await tasks.getOne(task.id)).due_date).toBe('');

    await trigger.click();
    await choices.getByRole('button', { name: en.task.today, exact: true }).click();
    await expect(trigger.locator('time')).toHaveText(todayLabel);
    if (phone) {
      const viewport = page.viewportSize();
      if (!viewport) throw new Error('Missing phone viewport');
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(panel).toHaveCount(0);
      await expect(page.getByRole('complementary', { name: en.inspector.title })).toBeVisible();
      await page.setViewportSize(viewport);
      await page.getByRole('link', { name: en.task.back }).click();
    }
    await expect(row.getByText(en.dueDate.today, { exact: true })).toBeVisible();
    await expect(inbox.locator('.task-row-content > .task-row-title')).toHaveText(before);

    // Let the running UI update its date without reloading or changing server time.
    await page.clock.setSystemTime(new Date(`${String(tomorrow.due_date)}T12:00:00Z`));
    await page.clock.fastForward(60_000);
    await expect(
      row.getByText(en.dueDate.overdue(todayLabel.slice(0, 6)), { exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: new RegExp(`^${en.projects.title} `) }).click();
    await page
      .getByRole('main')
      .getByRole('link', { name: new RegExp(`^${projectName}`) })
      .and(page.locator(`[href="/projects/${project.id}"]`))
      .click();
    const projectRow = page.getByRole('main').getByRole('link', { name: new RegExp(title) });
    await expect(
      projectRow.getByText(en.dueDate.overdue(todayLabel.slice(0, 6)), { exact: true }),
    ).toBeVisible();

    if (phone) await visit(page, '/');
    const search = page.getByRole('searchbox', { name: en.search.field });
    await search.fill(title);
    const result = page
      .getByRole('region', { name: en.search.results })
      .getByRole('link', { name: new RegExp(title) });
    await expect(
      result.getByText(en.dueDate.overdue(todayLabel.slice(0, 6)), { exact: true }),
    ).toBeVisible();
    await result
      .locator('..')
      .getByRole('button', { name: en.task.completeTask(title) })
      .click();
    await expect(result.getByText(en.task.done, { exact: true })).toBeVisible();
    await expect(result.locator('time')).toHaveCount(0);
  } finally {
    await tasks.update(task.id, { deleted_at: new Date().toISOString() });
    await tasks.update(laterTask.id, { deleted_at: new Date().toISOString() });
  }
});

test('Snoozed zeigt den bestätigten Rückkehrtag, Waiting bleibt bestehen', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const title = 'Choose a moving company';
  const waitingTitle = 'Wait for the keys';
  const snoozed = await tasks.create({
    owner: user.id,
    title,
    status: 'open',
    availability: 'available',
  });
  const waiting = await tasks.create({
    owner: user.id,
    title: waitingTitle,
    status: 'open',
    availability: 'available',
  });
  const phone = info.project.name.includes('phone');
  try {
    await tasks.update(snoozed.id, { availability: 'snoozed', snooze_date: '2099-12-31' });
    await tasks.update(waiting.id, { availability: 'waiting', due_date: 'today' });
    await signIn(page, email, password);

    const waitingGroup = page.getByRole('region', { name: en.move.waiting, exact: true });
    const waitingToggle = waitingGroup.getByRole('button', { name: /^Waiting \d+$/ });
    await waitingToggle.click();
    await expect(
      waitingGroup
        .getByRole('link', { name: new RegExp(waitingTitle) })
        .getByText(en.dueDate.today),
    ).toBeVisible();

    const snoozedGroup = page.getByRole('region', { name: en.move.snoozed, exact: true });
    await snoozedGroup.getByRole('button', { name: /^Snoozed \d+$/ }).click();
    const row = snoozedGroup.getByRole('link', { name: new RegExp(title) });
    await expect(row.getByText(en.move.until('31.12.2099'))).toBeVisible();
    await row.click();

    const { panel, trigger, choices } = await openDetails(page, phone);
    await trigger.click();
    await choices.getByRole('button', { name: en.move.tomorrow, exact: true }).click();
    await expect(choices).toHaveCount(0);
    const saved = await tasks.getOne(snoozed.id);
    expect(saved.snooze_date).toBe(saved.due_date);
    expect(saved.snooze_date).not.toBe('2099-12-31');
    if (phone) {
      await panel.getByRole('button', { name: en.move.close }).click();
      await page.getByRole('link', { name: en.task.back }).click();
    }
    await expect(row.getByText(en.move.until(shortDate(String(saved.snooze_date))))).toBeVisible();
    expect((await row.locator('.task-row-title').boundingBox())?.width).toBeGreaterThan(64);
    if (phone) await row.click();

    if (phone) await openDetails(page, phone);
    await trigger.click();
    await choices.getByRole('button', { name: en.task.today, exact: true }).click();
    await expect(choices).toHaveCount(0);
    if (phone) {
      await panel.getByRole('button', { name: en.move.close }).click();
      await page.getByRole('link', { name: en.task.back }).click();
    }
    const inbox = page.locator('section[aria-labelledby="inbox-heading"] > ul');
    await expect(inbox.getByRole('link', { name: new RegExp(title) })).toContainText(
      en.dueDate.today,
    );
    await expect(row).toHaveCount(0);
    expect((await tasks.getOne(waiting.id)).availability).toBe('waiting');
  } finally {
    await tasks.update(snoozed.id, { deleted_at: new Date().toISOString() });
    await tasks.update(waiting.id, { deleted_at: new Date().toISOString() });
  }
});
