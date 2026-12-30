/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { requestsDone, visit } from './requests';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

for (const [appearance, strength, accent] of [
  ['light', 'normal', 'rust'],
  ['dark', 'normal', 'rust'],
  ['light', 'subtle', 'blue'],
  ['dark', 'strong', 'blue'],
] as const) {
  test(`Verlauf und Dialoge in ${appearance}, ${strength}, ${accent}`, async ({
    page,
    baseURL,
  }, info) => {
    const phone = info.project.name.includes('phone');
    if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(
      ([look, color, accentColor]) => {
        localStorage.setItem('taskroom.appearance', look);
        localStorage.setItem('taskroom.colorStrength', color);
        localStorage.setItem('taskroom.accentColor', accentColor);
      },
      [appearance, strength, accent] as const,
    );
    const shot = async (name: string) => {
      await requestsDone(page);
      await atRest(page);
      await page.screenshot({
        path: `${shots}/102-${info.project.name}-${appearance}-${strength}-${name}.png`,
      });
    };
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: en.login.title })).toBeVisible();
    await shot('login');
    const pb = new PocketBase(baseURL);
    const { record: user } = await pb.collection('users').authWithPassword(email, password);
    const tasks = pb.collection('tasks');
    const projects = pb.collection('projects');
    const project = await projects.create<{ id: string; name: string }>({
      owner: user.id,
      name: 'Werkstatt',
      area: 'personal',
      color: 'green',
      symbol: 'lucide:wrench',
    });
    const ids: string[] = [];
    try {
      for (const title of ['Grundriss zeichnen', 'Regal ausmessen', 'Alte Dübel sortieren']) {
        const record = await tasks.create({
          owner: user.id,
          title,
          project: project.id,
          status: 'open',
          availability: 'available',
        });
        ids.push(record.id);
      }
      await tasks.update(ids[1], { status: 'done' });
      await tasks.update(ids[2], { deleted_at: new Date().toISOString() });
      await signIn(page, email, password);
      await page.getByRole('button', { name: en.appMenu.open }).click();
      await expect(page.getByRole(phone ? 'dialog' : 'menu')).toBeVisible();
      await shot('menu');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: en.capture.open, exact: true }).click();
      await expect(page.getByLabel(en.capture.field)).toBeFocused();
      await shot('capture');
      await page.keyboard.press('Escape');
      await visit(page, '/tasks/' + ids[0]);
      await page.getByRole('button', { name: en.move.title, exact: true }).click();
      await expect(page.getByRole('group', { name: en.move.assignment })).toBeVisible();
      await shot('move');
      for (const [path, title] of [
        ['all-done', 'Regal ausmessen'],
        ['trash', 'Alte Dübel sortieren'],
      ] as const) {
        await visit(page, '/' + path);
        const row = page.getByRole('main').getByRole('listitem').filter({ hasText: title }).first();
        await expect(row).toContainText(project.name);
        await expect(
          row.locator(path === 'trash' ? '.project-symbol' : '.check-box'),
        ).toBeVisible();
        await expect(row.getByRole('button')).toHaveCSS('min-height', phone ? '44px' : '32px');
        await expect(row.locator('.task-history-task-title')).toHaveCSS(
          'text-decoration-line',
          path === 'all-done' ? 'line-through' : 'none',
        );
        await shot(path);
      }
      if (strength === 'normal' && appearance === 'light') {
        const url = '**/api/collections/projects/records?*';
        await page.route(url, (route) => route.fulfill({ status: 400, json: {} }));
        await visit(page, '/trash');
        const main = page.getByRole('main');
        await expect(main.getByRole('alert')).toContainText(en.inbox.projectsLoadFailed);
        await page.unroute(url);
        await main.getByRole('button', { name: en.inbox.retry }).click();
        await expect(main.getByRole('alert')).toHaveCount(0);
        await expect(main.getByText(project.name, { exact: true })).toBeVisible();
      }
    } finally {
      for (const id of ids)
        await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
      await projects.delete(project.id);
    }
  });
}
