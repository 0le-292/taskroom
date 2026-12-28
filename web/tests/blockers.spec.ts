import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Blockers in Details, loop prevention and Move confirmation', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const {
    record: { id: owner },
  } = await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const pairs = pb.collection('blockers');
  const project = await projects.create({ owner, name: 'Workshop', area: 'personal' });
  const ids: string[] = [];
  async function create(title: string) {
    const { id } = await tasks.create({
      owner,
      title,
      project: project.id,
      status: 'open',
      availability: 'available',
    });
    ids.push(id);
    return id;
  }
  const phone = info.project.name.includes('phone');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const details = page.locator('.task-details');
  const shot = (name: string) =>
    page.screenshot({ path: shots + '/' + info.project.name + '-54-' + name + '.png' });
  async function openDetails() {
    if (phone) await button(en.inspector.title).click();
    await button(en.details.title).click();
  }
  try {
    const first = await create('Measure the room');
    const middle = await create('Choose shelves');
    const last = await create('Install shelves');
    const done = await create('Plan the layout');
    await tasks.update(done, { status: 'done' });
    await create('Paint the floor');
    await pairs.create({ owner, task: last, blocker: middle });
    await pairs.create({ owner, task: middle, blocker: done });
    await signIn(page, email, password);
    await page.getByRole('link', { name: /Choose shelves/ }).click();
    await openDetails();
    await expect(details.getByText('Plan the layout')).toHaveCSS(
      'text-decoration-line',
      'line-through',
    );
    await button(en.blockers.add).click();
    const picker = page.getByRole(phone ? 'dialog' : 'region', {
      name: en.blockers.by,
      exact: true,
    });
    const search = picker.getByLabel(en.search.field);
    await expect(search).toBeFocused();
    await expect(picker.getByRole('button', { name: 'Choose shelves' })).toHaveCount(0);
    await expect(picker.getByRole('button', { name: 'Plan the layout' })).toHaveCount(0);
    await expect(picker.getByRole('button', { name: /Install shelves/ })).toBeDisabled();
    await expect(picker.getByText(en.blockers.loop)).toBeVisible();
    await shot('choices');
    await search.fill(' ROOM ');
    await expect(picker.getByRole('button', { name: /Install shelves/ })).toHaveCount(0);
    const path = '**/api/collections/blockers/records';
    await page.route(path, (route) => route.fulfill({ status: 400, json: {} }), { times: 1 });
    await button('Measure the room').click();
    await expect(picker.getByRole('alert')).toBeVisible();
    await expect(search).toHaveValue(' ROOM ');
    await button('Measure the room').click();
    await expect(picker).toHaveCount(0);
    await expect(details.getByRole('link', { name: 'Measure the room' })).toBeVisible();
    await shot('details');
    await button(en.blockers.remove('Plan the layout')).click();
    await expect(details.getByText('Plan the layout')).toHaveCount(0);
    await details.getByRole('link', { name: 'Measure the room' }).click();
    await expect(page).toHaveURL('/tasks/' + first);
    await openDetails();
    await atRest(page);
    await details.getByRole('link', { name: 'Choose shelves' }).click();
    await expect(page).toHaveURL('/tasks/' + middle);
    const move = page.getByRole(phone ? 'dialog' : 'region', { name: en.move.title, exact: true });
    await button(en.move.title).click();
    await button(en.move.unassigned).click();
    await expect(move.getByText(en.move.removes(2))).toBeVisible();
    await shot('move');
    await button(en.move.cancel).click();
    expect((await tasks.getOne(middle)).project).toBe(project.id);
    await button(en.move.unassigned).click();
    await move.getByRole('button', { name: en.move.title, exact: true }).click();
    await expect(move).toHaveCount(0);
    expect((await tasks.getOne(middle)).project).toBe('');
    expect(
      await pairs.getFullList({
        filter: pb.filter('task = {:id} || blocker = {:id}', { id: middle }),
      }),
    ).toHaveLength(0);
    await openDetails();
    await expect(details.getByText(en.blockers.by)).toHaveCount(0);
  } finally {
    for (const id of ids)
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    await projects.delete(project.id);
  }
});
