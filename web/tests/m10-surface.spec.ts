/// <reference lib="dom" />

import { expect, test, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { shortDate } from './short-date';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const projectName = 'Netzwerksegmentierung Azubi-Labor 2027';
const taskTitle = 'Sicherheitskonzept abstimmen';
const longTitle = 'Check the network configuration. '.repeat(17).trim();
const shortTitle = 'Check the network configuration';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');
test.describe.configure({ timeout: 60_000 });

let pb: PocketBase;
let project: string;
let task: string;
let dueDate: string;

test.beforeEach(async ({ baseURL, page }, info) => {
  if (!info.project.name.includes('phone'))
    await page.setViewportSize({ width: 1440, height: 900 });
  pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  ({ id: project } = await pb.collection('projects').create({
    owner: record.id,
    name: projectName,
    area: 'work',
    color: 'blue',
  }));
  const recordTask = await pb.collection('tasks').create({
    owner: record.id,
    project,
    title: taskTitle,
    due_date: 'tomorrow',
    status: 'open',
    availability: 'available',
  });
  task = recordTask.id;
  dueDate = String(recordTask.due_date);
});

test.afterEach(async () => {
  if (!project) return;
  const tasks = pb.collection('tasks');
  const records = await tasks.getFullList({
    filter: pb.filter('deleted_at = "" && (project = {:project} || title = {:title})', {
      project,
      title: shortTitle,
    }),
  });
  for (const { id } of records) {
    await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
  }
  await pb.collection('projects').delete(project);
});

async function openProject(page: Page) {
  await page.getByRole('link', { name: /^Projects/ }).click();
  const main = page.getByRole('main');
  await main.getByRole('link', { name: new RegExp(projectName) }).click();
  return main;
}

async function screenshots(page: Page, device: string, scene: string): Promise<void> {
  const html = page.locator('html');
  const previous = await html.getAttribute('data-appearance');
  for (const look of ['light', 'dark']) {
    await html.evaluate((element, value) => (element.dataset.appearance = value), look);
    await atRest(page);
    await page.screenshot({ path: `${shots}/${device}-144-${scene}-${look}.png` });
  }
  await html.evaluate((element, value) => {
    if (value === null) delete element.dataset.appearance;
    else element.dataset.appearance = value;
  }, previous);
}

test('Move kürzt lange Project-Namen und hält den Haken im sichtbaren Bereich', async ({
  page,
}, info) => {
  const phone = info.project.name.includes('phone');
  await signIn(page, email, password);
  await page.getByRole('link', { name: new RegExp(taskTitle) }).click();
  await page.getByRole('button', { name: en.move.title, exact: true }).click();
  const panel = page.getByRole(phone ? 'dialog' : 'region', { name: en.move.title });
  const selected = panel.getByRole('button', { name: projectName, exact: true });
  await expect(selected).toHaveAttribute('aria-current', 'true');
  await atRest(page);
  const dimensions = await selected.evaluate((row) => {
    const label = row.querySelector('span:last-of-type')!;
    const check = row.querySelector('svg:last-child')!;
    const panel = row.closest('.menu, .dialog')!;
    return {
      truncated:
        label.scrollWidth > label.clientWidth &&
        getComputedStyle(label).textOverflow === 'ellipsis',
      checkRight: check.getBoundingClientRect().right,
      panelRight: panel.getBoundingClientRect().right,
      panelOverflow: panel.scrollWidth - panel.clientWidth,
      viewportOverflow: document.documentElement.scrollWidth - window.innerWidth,
      viewportRight: window.innerWidth,
    };
  });
  expect(dimensions.truncated).toBe(true);
  expect(dimensions.checkRight).toBeLessThanOrEqual(dimensions.panelRight);
  expect(dimensions.checkRight).toBeLessThanOrEqual(dimensions.viewportRight);
  expect(dimensions.panelOverflow).toBe(0);
  expect(dimensions.viewportOverflow).toBe(0);
  await screenshots(page, info.project.name, 'move');
});

test('New task behält zu langen Text und speichert erst nach der Korrektur', async ({
  page,
}, info) => {
  await signIn(page, email, password);
  await page.getByRole('button', { name: en.capture.open, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: en.capture.title });
  const field = dialog.getByRole('textbox', { name: en.capture.field });
  const save = dialog.getByRole('button', { name: en.capture.submit });
  await expect(field).toBeFocused();
  await page.keyboard.insertText(longTitle);
  await expect(field).toHaveValue(longTitle);
  await expect(dialog.getByRole('alert')).toHaveText('Use 500 characters or fewer');
  await expect(save).toBeDisabled();
  await field.press('Enter');
  await expect(field).toHaveValue(longTitle);
  await screenshots(page, info.project.name, 'title-limit');
  await field.fill(shortTitle);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await field.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: shortTitle, exact: true })).toBeVisible();
});

test('Project-Liste setzt Fortschritt und Due date am iPhone unter den Titel', async ({
  page,
}, info) => {
  const phone = info.project.name.includes('phone');
  for (let index = 0; index < 8; index += 1) {
    await pb.collection('checklist_items').create({
      owner: pb.authStore.record?.id,
      task,
      title: `Checklist item ${index + 1}`,
      done: index < 3,
    });
  }
  const afterDue = new Date(Date.now() + 2 * 86_400_000);
  await page.clock.setFixedTime(afterDue);
  await signIn(page, email, password);
  const main = await openProject(page);
  const row = main.locator('.project-task-list .task-row-link').filter({ hasText: taskTitle });
  const title = row.getByText(taskTitle, { exact: true });
  const progress = row.locator('.row-progress');
  const due = row.locator('time');
  await expect(progress).toBeVisible();
  await expect(due).toBeVisible();
  await atRest(page);
  const [titleBox, progressBox, dueBox] = await Promise.all(
    [title, progress, due].map((element) => element.boundingBox()),
  );
  if (!titleBox || !progressBox || !dueBox) throw new Error('Project row is incomplete');
  if (phone) {
    expect(progressBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
    expect(dueBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
    expect(progressBox.x).toBeCloseTo(titleBox.x, 0);
    // Level with the title, as in the Inbox.
    const middle = titleBox.y + titleBox.height / 2;
    const item = main.locator('.project-task-list > li').filter({ hasText: taskTitle });
    for (const control of [item.locator('.check-box'), item.locator('.icon-button svg')]) {
      const box = await control.boundingBox();
      if (!box) throw new Error('Project row is incomplete');
      expect(Math.abs(box.y + box.height / 2 - middle)).toBeLessThanOrEqual(1);
    }
    expect(await title.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
      titleBox.width + 1,
    );
  } else {
    expect(progressBox.y).toBeLessThan(titleBox.y + titleBox.height);
    expect(dueBox.y).toBeLessThan(titleBox.y + titleBox.height);
  }
  await expect(due).toHaveText(en.dueDate.overdue(shortDate(dueDate, afterDue)));
  await screenshots(page, info.project.name, 'project-list');
});

test('Project, Titel und Checklist behalten zu lange Entwürfe', async ({ page }) => {
  await signIn(page, email, password);
  const main = await openProject(page);
  const projectAdd = main.getByRole('textbox', { name: en.projects.addTask });
  const taskLink = main.getByRole('link', { name: new RegExp(taskTitle) });
  const limit = 'Use 500 characters or fewer';

  await projectAdd.fill(longTitle);
  await projectAdd.press('Enter');
  await expect(projectAdd).toHaveValue(longTitle);
  await expect(projectAdd).toHaveAccessibleDescription(limit);
  await expect(main.locator('.project-task-list > li')).toHaveCount(1);

  await taskLink.click();
  const rename = en.task.rename(taskTitle);
  await main.getByRole('button', { name: rename }).click();
  const title = main.getByRole('textbox', { name: rename });
  await title.fill(longTitle);
  await title.press('Enter');
  await title.blur();
  await expect(title).toHaveValue(longTitle);
  await expect(title).toHaveAccessibleDescription(limit);
  expect((await pb.collection('tasks').getOne(task)).title).toBe(taskTitle);

  // Leaving the Task keeps the invalid draft, and returning does not save it.
  await main.getByRole('link', { name: projectName, exact: true }).click();
  await expect(projectAdd).toHaveValue(longTitle);
  await atRest(page);
  await taskLink.click();
  await expect(title).toHaveValue(longTitle);
  await title.fill(shortTitle);
  await title.press('Enter');
  await expect(main.getByRole('button', { name: en.task.rename(shortTitle) })).toBeVisible();

  await main.getByRole('button', { name: en.checklist.add, exact: true }).click();
  const checklistAdd = main.getByRole('textbox', { name: en.checklist.addItem });
  await checklistAdd.fill(longTitle);
  await checklistAdd.press('Enter');
  await expect(checklistAdd).toHaveValue(longTitle);
  await expect(checklistAdd).toHaveAccessibleDescription(limit);
  const itemName = 'Verify access rules';
  await checklistAdd.fill(itemName);
  await checklistAdd.press('Enter');
  const itemRename = en.checklist.rename(itemName);
  await main.getByRole('button', { name: itemRename }).click();
  const item = main.getByRole('textbox', { name: itemRename });
  await item.fill(longTitle);
  await item.press('Enter');
  await expect(item).toHaveValue(longTitle);
  await expect(item).toHaveAccessibleDescription(limit);
  await item.fill('Verify firewall rules');
  await item.press('Enter');
  await expect(
    main.getByRole('button', { name: en.checklist.rename('Verify firewall rules') }),
  ).toBeVisible();
});

test('Board legt eine neue Task erst nach der Korrektur ihres Titels an', async ({
  page,
}, info) => {
  const name = 'Rollout';
  await pb.send('/api/taskroom/boards', {
    method: 'POST',
    body: { id: 'm10boardlimit01', name, project, columns: en.boards.defaultColumns },
  });
  await signIn(page, email, password);
  const main = await openProject(page);
  await main.getByRole('tab', { name, exact: true }).click();
  await main
    .locator('.board-column')
    .first()
    .getByRole('button', { name: en.projects.addTask })
    .click();
  const field = page.getByRole('textbox', { name: en.boards.newOrExisting });
  await field.fill(longTitle);
  await field.press('Enter');
  await expect(field).toHaveValue(longTitle);
  await expect(field).toHaveAccessibleDescription('Use 500 characters or fewer');
  await field.fill(shortTitle);
  await field.press('Enter');
  await expect(field).toHaveValue('');
  if (info.project.name.includes('phone')) await page.keyboard.press('Escape');
  await expect(main.locator('.board-card').getByText(shortTitle, { exact: true })).toBeVisible();
});

test('TEP-Verlauf bewegt sich beim Öffnen und Schließen und beachtet weniger Bewegung', async ({
  page,
}, info) => {
  const title = 'Read for ten minutes';
  const teps = pb.collection('teps');
  const tep = await teps.create({
    owner: pb.authStore.record?.id,
    title,
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
  });
  try {
    await signIn(page, email, password);
    await page.locator('a[href="/teps"]').click();
    const row = page.locator('.tep-row').filter({ hasText: title });
    const toggle = row.locator('.tep-toggle');
    const history = row.getByRole('img', { name: en.teps.weekSummary(0, 1) });
    await page.evaluate(() => {
      document.addEventListener('animationstart', ({ target }) => {
        if (target instanceof HTMLElement && target.matches('.tep-row .disclosure-content')) {
          target
            .closest('.tep-row')
            ?.setAttribute('data-history-motion', target.dataset.motion ?? '');
        }
      });
    });
    await toggle.click();
    await expect(history).toBeVisible();
    await expect(row).toHaveAttribute('data-history-motion', 'opening');
    await screenshots(page, info.project.name, 'tep-history');
    await toggle.click();
    await expect(history).toHaveCount(0);
    await expect(row).toHaveAttribute('data-history-motion', 'leaving');

    await atRest(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await toggle.click();
    await expect(history).toBeVisible();
    await toggle.click();
    await expect(history).toHaveCount(0);
    await expect(row.locator('.disclosure-content')).toHaveCount(0);
    await expect(row).toHaveAttribute('data-history-motion', 'leaving');
  } finally {
    await teps.delete(tep.id);
  }
});
