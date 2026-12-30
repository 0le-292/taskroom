/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';
import { en } from '../src/i18n/en';
import { signIn } from './sign-in';
const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Settings follow device appearance, apply immediately and persist', async ({
  page,
  baseURL,
}, info) => {
  const phone = info.project.name.includes('phone');
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects'),
    tasks = pb.collection('tasks');
  const ids: string[] = [],
    projectIds: string[] = [];
  try {
    for (const [title, name, color] of [
      ['Buy groceries', 'Household', 'rose'],
      ['Draw floor plan', 'Renovation', 'blue'],
    ] as const) {
      const project = await projects.create({ owner: user.id, name, area: 'personal', color });
      projectIds.push(project.id);
      const task = await tasks.create({
        owner: user.id,
        title,
        project: project.id,
        status: 'open',
        availability: 'available',
      });
      ids.push(task.id);
    }
    await page.emulateMedia({ colorScheme: 'dark' });
    await signIn(page, email, password);
    await page.goto('/settings');
    const root = page.locator('html');
    const choose = async (group: string, name: string) => {
      const button = page
        .getByRole('group', { name: group, exact: true })
        .getByRole('button', { name, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    };
    const s = en.settings;
    await expect(root).toHaveAttribute('data-appearance', 'light');
    await expect(page.getByRole('group', { name: s.columnStyle })).toHaveCount(phone ? 0 : 1);
    const rows = page.locator(phone ? '.setting-examples .task-row' : '.sidebar .task-row').first();
    const symbol = rows.locator('.project-symbol');
    const project = rows.locator('.task-row-project').first();
    await expect(symbol).toBeVisible();
    const projectColor = await symbol.evaluate((element) => getComputedStyle(element).color);
    await expect(project).toHaveCSS('color', projectColor);
    await expect(rows).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.setting h2').first()).toHaveCSS('font-size', '15px');
    const choice = page.locator('.setting-choices button').first();
    await expect(choice).toHaveCSS('height', phone ? '44px' : '28px');
    const shot = async (name: string) => {
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({
        path: `${shots}/97-${info.project.name}-${name}.png`,
        animations: 'disabled',
      });
    };
    await shot('light');
    await choose(s.colorStrength, s.strengths.subtle);
    await expect(symbol).toHaveCSS('color', projectColor);
    await expect(project).not.toHaveCSS('color', projectColor);
    await expect(rows).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await choose(s.colorStrength, s.strengths.strong);
    await expect(project).toHaveCSS('color', projectColor);
    await expect(rows).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await choose(s.accentColor, s.accentColors.blue);
    await choose(s.appearance, s.appearances.system);
    await expect(root).toHaveAttribute('data-appearance', 'dark');
    await page.reload();
    await expect(root).toHaveAttribute('data-appearance', 'dark');
    await expect(root).toHaveAttribute('data-color-strength', 'strong');
    await expect(root).toHaveAttribute('data-accent-color', 'blue');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#161616');
    await expect(rows.locator('.project-symbol')).toBeVisible();
    await shot('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(root).toHaveAttribute('data-appearance', 'light');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      /^#fff(?:fff)?$/i,
    );
  } finally {
    for (const id of ids)
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    for (const id of projectIds) await projects.delete(id);
  }
});

// Keep the application bundle out of the first frame, even on a fast test server.
test('The page already has the chosen background before React loads', async ({ page }) => {
  await page.route('**/*.js', (route) => route.abort());
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  const root = page.locator('html');
  await expect(root).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  for (const preference of ['system', 'dark']) {
    await page.evaluate((value) => localStorage.setItem('taskroom.appearance', value), preference);
    await page.reload();
    await expect(root).toHaveCSS('background-color', 'rgb(22, 22, 22)');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#161616');
    await expect(
      page.locator('meta[name="apple-mobile-web-app-status-bar-style"]'),
    ).toHaveAttribute('content', 'black-translucent');
    await page.emulateMedia({ colorScheme: 'light' });
  }
});

// Nutzer 30.12.2026 (DESIGN.md 6): auf dunklem Grund ist der oberste Strich immer blau.
test('The Taskroom mark is blue in dark and follows the accent in light', async ({ page }) => {
  await page.goto('/login');
  const top = page.locator('.login-brand .icon rect').first();
  for (const [appearance, accent, color] of [
    ['light', 'rust', 'rgb(180, 82, 43)'],
    ['light', 'blue', 'rgb(42, 95, 203)'],
    ['dark', 'rust', 'rgb(130, 168, 245)'],
    ['dark', 'blue', 'rgb(130, 168, 245)'],
  ] as const) {
    await page.evaluate(
      ([look, name]) => {
        localStorage.setItem('taskroom.appearance', look);
        localStorage.setItem('taskroom.accentColor', name);
      },
      [appearance, accent] as const,
    );
    await page.reload();
    await expect(top).toHaveCSS('fill', color);
  }
});
