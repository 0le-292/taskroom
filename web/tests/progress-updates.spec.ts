/// <reference lib="dom" />

import { expect, test } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

test('Progress updates: anlegen, bearbeiten, löschen und genau einen Eintrag zurückholen', async ({
  page,
  context,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const updates = pb.collection('progress_updates');
  const title = 'Organize the moving day';
  const task = await tasks.create({
    owner: user.id,
    title,
    status: 'open',
    availability: 'available',
  });
  const otherTask = await tasks.create({
    owner: user.id,
    title: 'Choose a storage unit',
    status: 'open',
    availability: 'available',
  });
  const phone = info.project.name.includes('phone');
  const copy = en.progressUpdates;
  const oldText = 'Boxes ordered';
  const draftText = 'Moving company contacted';
  const newestText = 'Moving company called';
  const revisedText = 'Moving company confirmed Friday';

  try {
    const oldest = await updates.create({
      task: task.id,
      owner: user.id,
      text: oldText,
      written_at: '2020-12-01 23:30:00.000Z',
    });
    await updates.create({
      task: otherTask.id,
      owner: user.id,
      text: 'Storage unit reserved',
    });

    await page.clock.install();
    await signIn(page, email, password);
    await page.getByRole('link', { name: title, exact: true }).click();
    const panel = page.getByRole(phone ? 'dialog' : 'complementary', { name: en.inspector.title });
    const toggle = panel.getByRole('button', { name: /^Progress updates / });
    const addField = panel.getByRole('textbox', { name: copy.add, exact: true });
    const addButton = panel.getByRole('button', { name: copy.add, exact: true });
    const list = panel.getByRole('list', { name: copy.title });
    const entries = list.getByRole('listitem');

    if (phone) await page.getByRole('button', { name: en.inspector.title, exact: true }).click();
    await expect(toggle).toHaveAccessibleName(copy.count('1'));
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(addField).toHaveCount(0);
    await toggle.click();
    await expect(entries).toHaveCount(1);
    await expect(entries.first().locator('time')).toHaveText('02.12.2020');
    await expect(page.locator('.task-body')).not.toContainText(oldText);
    if (phone) {
      await atRest(page);
      for (const control of [toggle, addField, addButton, entries.first().getByRole('button')]) {
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
    }

    // The server saves the update, then the connection drops through the follow-up read.
    const recordsPath = /\/api\/collections\/progress_updates\/records(?:[/?]|$)/;
    await page.route(recordsPath, async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort('internetdisconnected');
      } else if (new URL(request.url()).pathname.includes('/records/')) {
        await route.abort('internetdisconnected');
      } else {
        await route.fallback();
      }
    });
    await addField.fill(draftText);
    await addButton.click();
    await expect(panel.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(addField).toHaveValue(draftText);
    await toggle.click();
    await expect(addField).toHaveCount(0);
    await toggle.click();
    await expect(addField).toHaveValue(draftText);
    await page.unroute(recordsPath);
    const saved = await updates.getFirstListItem(pb.filter('text = {:text}', { text: draftText }));
    await updates.update(saved.id, { text: newestText });
    await context.setOffline(true);
    await addButton.click();
    await expect(panel.getByRole('alert')).toHaveText(en.toast.notSaved);
    await expect(addField).toBeEditable();
    await context.setOffline(false);
    await expect(addField).toHaveValue(draftText);
    await addButton.click();
    await expect(addField).toHaveValue('');
    await expect(toggle).toHaveAccessibleName(copy.count('2'));
    await expect(entries.locator('p')).toHaveText([newestText, oldText]);
    await expect(list).not.toContainText('Storage unit reserved');
    await page.screenshot({ path: `${shots}/${info.project.name}-issue-32-progress-updates.png` });

    const newest = entries.filter({ hasText: newestText });
    const action = (label: string) =>
      phone
        ? page.getByRole('dialog', { name: copy.more }).getByRole('button', { name: label })
        : panel.getByRole('menuitem', { name: label, exact: true });
    const more = newest.getByRole('button', { name: copy.more });
    await more.click();
    await expect(action(copy.edit)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await more.click();
    await action(copy.edit).click();
    const editor = panel.getByRole('textbox', { name: copy.edit, exact: true });
    await expect(editor).toBeFocused();
    await editor.fill(revisedText);
    await panel.getByRole('button', { name: copy.save, exact: true }).click();
    await expect(entries.locator('p')).toHaveText([revisedText, oldText]);
    expect((await updates.getOne(saved.id)).written_at).toBe(saved.written_at);

    const edited = entries.filter({ hasText: revisedText });
    const textFromOtherDevice = 'Moving company confirmed Saturday';
    await updates.update(saved.id, { text: textFromOtherDevice });
    await edited.getByRole('button', { name: copy.more }).click();
    await action(en.task.delete).click();
    await expect(toggle).toHaveAccessibleName(copy.count('1'));
    await expect(edited).toHaveCount(0);
    const toast = (phone ? panel : page).getByRole('status').filter({
      hasText: en.toast.progressUpdateDeleted,
    });
    const undo = toast.getByRole('button', { name: en.toast.undo });
    await expect(undo).toBeVisible();

    // A concurrent edit of another update must survive Undo.
    await updates.update(oldest.id, { text: 'Boxes delivered' });
    await undo.click();
    await expect(entries.locator('p')).toHaveText([textFromOtherDevice, 'Boxes delivered']);
    const restored = await updates.getOne(saved.id);
    expect(restored.text).toBe(textFromOtherDevice);
    expect(restored.written_at).toBe(saved.written_at);
    expect(restored.task).toBe(task.id);

    await entries
      .filter({ hasText: textFromOtherDevice })
      .getByRole('button', { name: copy.more })
      .click();
    await action(en.task.delete).click();
    await expect(undo).toBeVisible();
    await page.clock.fastForward(10_001);
    await expect(undo).toHaveCount(0);
    await expect(entries).toHaveCount(1);

    // A row deleted on another device must disappear without offering to recreate it.
    await updates.delete(oldest.id);
    await entries.first().getByRole('button', { name: copy.more }).click();
    await action(en.task.delete).click();
    await expect(toggle).toHaveAccessibleName(copy.count('0'));
    await expect(undo).toHaveCount(0);
  } finally {
    await tasks.update(task.id, { deleted_at: new Date().toISOString() });
    await tasks.update(otherTask.id, { deleted_at: new Date().toISOString() });
  }
});

test('Progress updates: verlorene Antworten kosten weder Text noch Undo', async ({
  page,
  context,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const tasks = pb.collection('tasks');
  const updates = pb.collection('progress_updates');
  const title = 'Paint the new flat';
  const task = await tasks.create({
    owner: user.id,
    title,
    status: 'open',
    availability: 'available',
  });
  const phone = info.project.name.includes('phone');
  const copy = en.progressUpdates;
  const recordsPath = /\/api\/collections\/progress_updates\/records(?:[/?]|$)/;
  const deletePath = /\/api\/taskroom\/progress-updates\//;
  const stored = async () =>
    (await updates.getFullList({ filter: pb.filter('task = {:id}', { id: task.id }) })).map(
      ({ text }) => text as string,
    );

  try {
    await signIn(page, email, password);
    await page.getByRole('link', { name: title, exact: true }).click();
    const panel = page.getByRole(phone ? 'dialog' : 'complementary', { name: en.inspector.title });
    const contextButton = page.getByRole('button', { name: en.inspector.title, exact: true });
    const toggle = panel.getByRole('button', { name: /^Progress updates / });
    const addField = panel.getByRole('textbox', { name: copy.add, exact: true });
    const addButton = panel.getByRole('button', { name: copy.add, exact: true });
    const entries = panel.getByRole('list', { name: copy.title }).getByRole('listitem');
    const choose = async (label: string) => {
      await entries.first().getByRole('button', { name: copy.more }).click();
      await (
        phone
          ? page.getByRole('dialog', { name: copy.more }).getByRole('button', { name: label })
          : panel.getByRole('menuitem', { name: label, exact: true })
      ).click();
    };
    if (phone) await contextButton.click();
    await toggle.click();

    // Saved without an answer, then changed: the changed text wins and stays one entry.
    await page.route(recordsPath, async (route) => {
      if (route.request().method() === 'POST') expect((await route.fetch()).ok()).toBe(true);
      await route.abort('internetdisconnected');
    });
    await addField.fill('Primer bought');
    await addButton.click();
    await expect(panel.getByRole('alert')).toHaveText(en.toast.notSaved);
    expect(await stored()).toEqual(['Primer bought']);
    await page.unroute(recordsPath);
    await addField.fill('Primer and brushes bought');
    await addButton.click();
    await expect(addField).toHaveValue('');
    await expect(entries.locator('p')).toHaveText(['Primer and brushes bought']);
    expect(await stored()).toEqual(['Primer and brushes bought']);

    // Deleted without an answer: Undo is offered, and survives a failed attempt.
    const toastOf = (text: string) =>
      (phone ? panel : page).getByRole('status').filter({ hasText: text });
    await page.route(deletePath, async (route) => {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort('internetdisconnected');
    });
    await choose(en.task.delete);
    await expect(toastOf(en.toast.progressUpdateDeleted)).toBeVisible();
    await expect(entries).toHaveCount(0);
    expect(await stored()).toEqual([]);
    await context.setOffline(true);
    const undo = page.getByRole('button', { name: en.toast.undo });
    await undo.click();
    await expect(toastOf(en.toast.notSaved)).toBeVisible();
    await context.setOffline(false);
    await undo.click();
    await expect(entries.locator('p')).toHaveText(['Primer and brushes bought']);
    expect(await stored()).toEqual(['Primer and brushes bought']);

    // The form closes while saving: the failure is still reported and the draft is kept.
    let fail = (): void => undefined;
    const closed = new Promise<void>((resolve) => (fail = resolve));
    await page.route(recordsPath, async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      await closed;
      await route.abort('internetdisconnected');
    });
    await choose(copy.edit);
    const editor = panel.getByRole('textbox', { name: copy.edit, exact: true });
    await editor.fill('Walls primed');
    await panel.getByRole('button', { name: copy.save, exact: true }).click();
    await expect(editor).not.toBeEditable();
    if (phone) await page.keyboard.press('Escape');
    else await toggle.click();
    await expect(editor).toHaveCount(0);
    fail();
    await expect(page.getByRole('status').filter({ hasText: en.toast.notSaved })).toBeVisible();
    await page.unroute(recordsPath);
    if (phone) await contextButton.click();
    await toggle.click();
    if (phone) await choose(copy.edit);
    await expect(editor).toHaveValue('Walls primed');
    await expect(panel.getByRole('alert')).toHaveText(en.toast.notSaved);
    await panel.getByRole('button', { name: copy.save, exact: true }).click();
    await expect(entries.locator('p')).toHaveText(['Walls primed']);
  } finally {
    await tasks.update(task.id, { deleted_at: new Date().toISOString() });
  }
});
