import { test } from '@playwright/test';
import PocketBase from 'pocketbase';
import { signIn } from './sign-in';
import { visit } from './requests';
import { atRest } from './at-rest';
const email = process.env.TASKROOM_E2E_EMAIL ?? '', password = process.env.TASKROOM_E2E_PASSWORD ?? '', shots = process.env.SCREENSHOT_DIR ?? '';
test('sizes', async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== 'webkit-desktop');
  test.setTimeout(120000);
  const pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  const p = await pb.collection('projects').create({ owner: record.id, name: 'Werkstatt einrichten', area: 'personal', color: 'blue' });
  await pb.send('/api/taskroom/timelines', { method: 'POST', body: { id: 'groessen0000001', project: p.id, name: 'Ablauf' } });
  await pb.send('/api/taskroom/matrices', { method: 'POST', body: { id: 'groessen0000002', project: p.id, name: 'Prioritäten' } });
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const list: [string, number?, number?, object?][] = [['Regale für die lange Wand aussuchen und bestellen', -1, 3, { due_date: day(2) }], ['Boden streichen', 2, 5], ['Lampen anbringen', 5, 8, { availability: 'snoozed', snooze_date: day(5) }], ['Steckdosen setzen', 12, 12], ['Einweihung', 40, 40], ['Inventarliste schreiben'], ['Werkbank aufstellen', undefined, undefined, { availability: 'waiting' }], ['Altes Regal abbauen', -3, -2, { status: 'done' }]];
  let first = '', n = 0; const ids: string[] = [];
  for (const [title, a, b, extra] of list) {
    const t = await pb.collection('tasks').create({ owner: record.id, project: p.id, title, status: 'open', availability: 'available', ...extra });
    ids.push(t.id); first ||= t.id;
    if (a !== undefined) await pb.send(`/api/taskroom/tasks/${t.id}/period`, { method: 'POST', body: { timeline: 'groessen0000001', starts_on: day(a), ends_on: day(b!) } });
    if (n < 5) await pb.send('/api/taskroom/matrix-cards', { method: 'POST', body: { id: `groessenkarte0${n}`, task: t.id, matrix: 'groessen0000002', quadrant: ['do_first', 'plan', 'squeeze_in', 'maybe_never'][n % 4], before: '' } });
    n++;
  }
  await pb.collection('blockers').create({ owner: record.id, task: ids[1], blocker: ids[0] });
  await signIn(page, email, password);
  await visit(page, `/projects/${p.id}`);
  for (const [w, h] of [[1440, 900], [720, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.getByRole('tab', { name: 'Ablauf' }).click();
    for (const v of ['Weeks', 'Calendar', 'Agenda']) {
      await page.getByRole('tabpanel').getByRole('button', { name: v, exact: true }).click();
      await page.mouse.move(3, 3); await atRest(page);
      await page.screenshot({ path: `${shots}/g-${w}-${v}.png` });
      if (w === 1440) {
        await page.getByRole('tabpanel').getByRole('link', { name: /^Boden streichen/ }).click();
        const side = page.getByRole('complementary', { name: 'Boden streichen' });
        const d = side.getByRole('button', { name: 'Details' });
        if ((await d.getAttribute('aria-expanded')) === 'false') await d.click();
        await page.mouse.move(3, 3); await atRest(page);
        await page.screenshot({ path: `${shots}/g-${w}-${v}-task.png` });
        await page.keyboard.press('Escape');
      }
    }
    await page.getByRole('tab', { name: 'Prioritäten' }).click();
    await page.mouse.move(3, 3); await atRest(page);
    await page.screenshot({ path: `${shots}/g-${w}-matrix.png` });
  }
});
