/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const variant = process.env.PROBE ?? 'live';

test('probe', async ({ page, baseURL }, info) => {
  const pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  const project = await pb.collection('projects').create({
    owner: record.id,
    name: `P ${info.project.name} ${info.repeatEachIndex}`,
    area: 'personal',
  });
  const title = `T ${info.project.name} ${info.repeatEachIndex}`;
  const task = await pb.collection('tasks').create({
    owner: record.id,
    project: project.id,
    title,
    status: 'open',
    availability: 'available',
  });
  const log: string[] = [];
  const t0 = Date.now();
  const add = (s: string) => log.push(`${Date.now() - t0} ${s}`);
  page.on('request', (r) => add(`> ${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)}`));
  page.on('requestfailed', (r) => add(`! ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 60)} ${r.failure()?.errorText}`));
  page.on('response', (r) => add(`< ${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 60)}`));
  page.on('framenavigated', (f) => add(`nav ${f.url()}`));
  page.on('pageerror', (e) => add(`pageerror ${e.message}`));
  page.on('crash', () => add('crash'));
  if (variant === 'dead') await page.route('**/api/realtime', (route) => route.abort());
  try {
    await signIn(page, email, password);
    add('GOTO');
    await page.goto(`/projects/${project.id}`);
    add('GOTO done');
    await expect(
      page.locator('.project-task-list .task-row').filter({ hasText: title }),
    ).toHaveCount(1, { timeout: 8000 });
  } catch (error) {
    add(`FAIL ${String(error).slice(0, 200)}`);
    const body = await page.locator('body').innerText({ timeout: 2000 }).catch((e) => String(e).slice(0, 100));
    console.log(`PROBEFAIL ${variant} ${info.project.name} url=${page.url()}\n${log.slice(-45).join('\n')}\nBODY ${body.slice(0, 500)}`);
    throw error;
  } finally {
    await pb.collection('tasks').update(task.id, { project: '', status: 'done' });
    await pb.collection('projects').delete(project.id);
  }
});
