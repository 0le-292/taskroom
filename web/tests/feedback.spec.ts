/// <reference lib="dom" />

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import PocketBase, { type RecordModel } from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest, motionsEnd } from './at-rest';
import { visit } from './requests';
import { signIn } from './sign-in';

/**
 * #64: Rückmeldung beim Bedienen (DESIGN.md 5.1): Settings, Zeilenbewegung, Gedrückt-Zustand und
 * „weniger Bewegung“, am PC und im Handy-Format. Alle Tests teilen einen Nutzer; die Inbox ist vor
 * und nach jedem Test leer. Geprüft wird über Attribute, nie über feste Wartezeiten.
 */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const STORAGE_KEY = 'taskroom.animationStrength';
const HTML_ATTRIBUTE = 'data-animation-strength';
const strengths = ['subtle', 'normal', 'strong'] as const;

/** What the page did since its last load. */
interface Probe {
  /** Rows (or parts of rows) that got `data-motion`. */
  moved: string[];
  /** Rows or buttons that got `data-pressed`. */
  pressed: string[];
  /** Titles that had two rows in the same list at once. */
  doubles: string[];
}
type ProbeWindow = Window & { probe: Probe };

let pb: PocketBase;
let serial = 0;

const isPhone = (info: TestInfo) => info.project.name.includes('phone');
// Padded, so that no title is the start of another one (`hasText` matches substrings).
const unique = (info: TestInfo, title: string) =>
  `${title} ${info.project.name}-${String(++serial).padStart(3, '0')}`;

async function emptyInbox(): Promise<void> {
  const tasks = pb.collection('tasks');
  for (const task of await tasks.getFullList({ filter: 'status = "open" && deleted_at = ""' })) {
    await tasks.update(task.id, { status: 'done' });
  }
}

test.beforeEach(async ({ page, baseURL }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  await emptyInbox();

  await page.addInitScript(() => {
    const probe: Probe = { moved: [], pressed: [], doubles: [] };
    (window as unknown as ProbeWindow).probe = probe;
    const title = (row: Element) => row.querySelector('.task-row-title')?.textContent ?? '';

    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        const elements =
          mutation.type === 'attributes'
            ? [mutation.target as Element]
            : [...mutation.addedNodes]
                .filter((node): node is Element => node instanceof Element)
                .flatMap((node) => [node, ...node.querySelectorAll('*')]);
        for (const element of elements) {
          const row = element.closest('.task-row');
          if (row && element.hasAttribute('data-motion')) probe.moved.push(title(row));
          if (element.hasAttribute('data-pressed')) probe.pressed.push(element.className);
        }
      }
      for (const list of document.querySelectorAll('ul')) {
        const titles = [...list.querySelectorAll(':scope > .task-row')].map(title);
        probe.doubles.push(...titles.filter((name, index) => titles.indexOf(name) !== index));
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-motion', 'data-pressed'],
    });
  });
});

test.afterEach(emptyInbox);

function newTask(title: string, fields: Record<string, string> = {}): Promise<RecordModel> {
  return pb.collection('tasks').create({
    owner: pb.authStore.record?.id,
    title,
    status: 'open',
    availability: 'available',
    ...fields,
  });
}

const statusOf = async (id: string): Promise<unknown> =>
  (await pb.collection('tasks').getOne(id)).status;

const probed = (page: Page, key: keyof Probe): Promise<string[]> =>
  page.evaluate((name) => (window as unknown as ProbeWindow).probe[name], key);

const inbox = (page: Page): Locator => page.locator('section[aria-labelledby="inbox-heading"]');
/** Every row of a Task in the Inbox, including one that is only still there for its animation. */
const rows = (page: Page, title: string): Locator =>
  inbox(page).locator('.task-row').filter({ hasText: title });
const count = (page: Page): Locator => page.locator('#inbox-heading .count');
const completeButton = (page: Page, title: string): Locator =>
  inbox(page).getByRole('button', { name: en.task.completeTask(title), exact: true });
const toast = (page: Page, text: string): Locator =>
  page.getByRole('status').filter({ hasText: text });
const undo = (page: Page): Locator => page.getByRole('button', { name: en.toast.undo });

async function expectOneLiveRow(page: Page, title: string): Promise<void> {
  await expect(rows(page, title)).toHaveCount(1);
  await expect(rows(page, title)).not.toHaveAttribute('inert');
  await expect(rows(page, title)).not.toHaveAttribute('aria-hidden');
  await expect(completeButton(page, title)).toBeEnabled();
}

async function useStrength(page: Page, strength: string): Promise<void> {
  await page.addInitScript(([key, value]: [string, string]) => localStorage.setItem(key, value), [
    STORAGE_KEY,
    strength,
  ] as [string, string]);
}

/** Slows the start of the row animation down, so that a test can act in the middle of it. */
async function holdTick(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.documentElement.style.setProperty('--duration-tick-hold', '5s'),
  );
}

async function openFromAppMenu(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.getByRole('button', { name: en.appMenu.open }).click();
  await page.getByRole(isPhone(info) ? 'button' : 'menuitem', { name, exact: true }).click();
}

test('Settings: über das App menu, Stärke gilt sofort und bleibt', async ({ page }, info) => {
  const html = page.locator('html');
  await signIn(page, email, password);
  await expect(html).toHaveAttribute(HTML_ATTRIBUTE, 'normal');

  await page.getByRole('button', { name: en.appMenu.open }).click();
  const menu = isPhone(info)
    ? page.getByRole('dialog', { name: en.appMenu.title })
    : page.getByRole('menu');
  const entries = menu.getByRole(isPhone(info) ? 'button' : 'menuitem');
  await expect(entries.last()).toHaveText(en.appMenu.signOut);
  await expect(entries.nth(-2)).toHaveText(en.settings.title);
  await entries.nth(-2).click();

  await expect(page).toHaveURL(/\/settings$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: en.settings.title })).toBeVisible();
  const group = main.getByRole('group', { name: en.settings.animationStrength });
  const button = (strength: (typeof strengths)[number]) =>
    group.getByRole('button', { name: en.settings.strengths[strength], exact: true });

  async function expectChosen(chosen: (typeof strengths)[number]): Promise<void> {
    await expect(html).toHaveAttribute(HTML_ATTRIBUTE, chosen);
    for (const strength of strengths) {
      await expect(button(strength)).toHaveAttribute('aria-pressed', String(strength === chosen));
    }
  }

  await expectChosen('normal');
  await button('subtle').click();
  await expectChosen('subtle');
  await button('strong').click();
  await expectChosen('strong');
  await expect(main.getByText(en.settings.reducedMotion)).toBeHidden();
  await atRest(page);
  await page.screenshot({
    path: `${shots}/${info.project.name}-64-settings.png`,
    fullPage: false,
  });

  await page.reload();
  await expectChosen('strong');
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe('strong');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(main.getByText(en.settings.reducedMotion)).toBeVisible();
});

test('Settings: ein ungültiger gespeicherter Wert zählt als Normal', async ({ page }) => {
  await useStrength(page, 'wild');
  await signIn(page, email, password);
  await expect(page.locator('html')).toHaveAttribute(HTML_ATTRIBUTE, 'normal');
});

for (const strength of strengths) {
  test(`${strength}: drei Tasks direkt nacheinander abhaken, dann eine mit Undo zurück`, async ({
    page,
  }, info) => {
    const titles = ['Müll rausbringen', 'Blumen gießen', 'Post holen'].map((name) =>
      unique(info, name),
    );
    const tasks = [];
    for (const title of titles) tasks.push(await newTask(title));
    await useStrength(page, strength);
    await signIn(page, email, password);
    await expect(page.locator('html')).toHaveAttribute(HTML_ATTRIBUTE, strength);
    await expect(count(page)).toHaveText('3');

    for (const title of titles) await completeButton(page, title).click();
    await expect(count(page)).toHaveText('0');
    for (const title of titles) await expect(rows(page, title)).toHaveCount(0);
    for (const task of tasks) await expect.poll(() => statusOf(task.id)).toBe('done');
    await page.reload();
    await expect(count(page)).toHaveText('0');
    for (const title of titles) await expect(rows(page, title)).toHaveCount(0);

    // Undo as soon as the toast is there, which is usually in the middle of the movement.
    const title = unique(info, 'Fenster putzen');
    const task = await newTask(title);
    await page.reload();
    await completeButton(page, title).click();
    await undo(page).click();
    await expectOneLiveRow(page, title);
    await expect(count(page)).toHaveText('1');
    await expect.poll(() => statusOf(task.id)).toBe('open');
    expect(await probed(page, 'doubles')).toEqual([]);
    await page.reload();
    await expectOneLiveRow(page, title);
    expect(await statusOf(task.id)).toBe('open');
  });
}

test('Speichern fehlgeschlagen: die Task steht wieder genau einmal in der Inbox', async ({
  page,
}, info) => {
  const title = unique(info, 'Paket abgeben');
  const task = await newTask(title);
  await signIn(page, email, password);
  const records = /\/api\/collections\/tasks\/records\//;
  await page.route(records, async (route) => {
    if (route.request().method() === 'PATCH') await route.abort('internetdisconnected');
    else await route.fallback();
  });

  await completeButton(page, title).click();
  await expect(toast(page, en.toast.notSaved)).toBeVisible();
  await expectOneLiveRow(page, title);
  await expect(count(page)).toHaveText('1');
  expect(await probed(page, 'doubles')).toEqual([]);
  expect(await statusOf(task.id)).toBe('open');
  await page.unroute(records);
});

test('Speichern, Zähler und Toast warten nicht; Undo belebt dieselbe Zeile', async ({
  page,
}, info) => {
  const title = unique(info, 'Rechnung bezahlen');
  const later = unique(info, 'Termin absagen');
  const task = await newTask(title);
  await newTask(later);
  await signIn(page, email, password);
  await expect(count(page)).toHaveText('2');
  await holdTick(page);
  await rows(page, title).evaluate((row) => row.setAttribute('data-probe', 'same'));

  await completeButton(page, title).click();
  await expect(toast(page, en.toast.completed)).toBeVisible();
  await expect(count(page)).toHaveText('1');
  await expect.poll(() => statusOf(task.id)).toBe('done');
  const row = rows(page, title);
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute('inert');
  await expect(row).toHaveAttribute('aria-hidden', 'true');
  await expect(row).toHaveAttribute('data-motion');
  await expect(completeButton(page, title)).toHaveCount(0);

  await undo(page).click();
  await expectOneLiveRow(page, title);
  await expect(row).toHaveAttribute('data-probe', 'same');
  await expect(count(page)).toHaveText('2');
  await expect.poll(() => statusOf(task.id)).toBe('open');

  // Once a later row has finished its whole animation, the first one's removal would be overdue.
  await completeButton(page, later).click();
  await expect(rows(page, later)).toHaveCount(0, { timeout: 15_000 });
  await expectOneLiveRow(page, title);
  expect(await probed(page, 'doubles')).toEqual([]);
});

test('beim Laden und bei Änderungen von einem anderen Gerät bewegt sich nichts', async ({
  page,
}, info) => {
  const kept = unique(info, 'Bleibt');
  const finished = unique(info, 'Anderswo erledigt');
  const added = unique(info, 'Anderswo erfasst');
  await newTask(kept);
  const { id } = await newTask(finished);

  await signIn(page, email, password);
  await expect(rows(page, finished)).toHaveCount(1);
  expect(await probed(page, 'moved')).toEqual([]);
  await page.reload();
  await expect(rows(page, finished)).toHaveCount(1);
  expect(await probed(page, 'moved')).toEqual([]);

  await newTask(added);
  await pb.collection('tasks').update(id, { status: 'done' });
  // Coming back to the tab makes the app load again.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(rows(page, added)).toHaveCount(1);
  await expect(rows(page, finished)).toHaveCount(0);
  await expect(rows(page, kept)).toHaveCount(1);
  expect(await probed(page, 'moved')).toEqual([]);
});

test('weniger Bewegung geht Strong vor: nur der Farbwechsel bleibt', async ({ page }, info) => {
  const title = unique(info, 'Schreibtisch aufräumen');
  const other = unique(info, 'Akku laden');
  const task = await newTask(title);
  await newTask(other);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useStrength(page, 'strong');
  await signIn(page, email, password);
  const running = () =>
    page.evaluate(
      () =>
        document.getAnimations().filter((animation) => animation.playState === 'running').length,
    );

  await completeButton(page, title).click();
  await expect(rows(page, title)).toHaveCount(0, { timeout: 1000 });
  expect(await running()).toBe(0);
  await expect(page.locator('.task-row[data-motion]')).toHaveCount(0);
  await expect.poll(() => statusOf(task.id)).toBe('done');

  const button = completeButton(page, other);
  const style = () =>
    button.evaluate((element) => {
      const { backgroundColor, transform } = getComputedStyle(element);
      return { backgroundColor, transform };
    });
  await button.hover();
  const resting = await style();
  await page.mouse.down();
  await expect(button).toHaveAttribute('data-pressed');
  const pressed = await style();
  expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(pressed.transform);
  expect(pressed.backgroundColor).not.toBe(resting.backgroundColor);
  expect(await running()).toBe(0);
  // Released elsewhere, so nothing is clicked.
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect(page.locator('[data-pressed]')).toHaveCount(0);
});

test('Gedrückt-Zustand erscheint und bleibt nie hängen', async ({ page }, info) => {
  const title = unique(info, 'Reifen wechseln');
  await newTask(title);
  await signIn(page, email, password);
  const row = rows(page, title);
  const link = row.getByRole('link');
  const anyPressed = page.locator('[data-pressed]');

  if (!isPhone(info)) {
    await link.hover();
    await page.mouse.down();
    await expect(row).toHaveAttribute('data-pressed');
    await page.mouse.move(900, 600, { steps: 5 });
    await page.mouse.up();
    await expect(anyPressed).toHaveCount(0);
    return;
  }

  const touch = (...types: string[]) =>
    link.evaluate((element, names) => {
      for (const type of names) {
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
          }),
        );
      }
    }, types);

  // Signing in has pressed a button as well.
  await expect(anyPressed).toHaveCount(0);
  await page.evaluate(() => {
    (window as unknown as ProbeWindow).probe.pressed.length = 0;
  });
  // A scroll takes the pointer away before the delay is over: nothing may flash, not even later.
  await touch('pointerdown', 'pointercancel');
  await expect(anyPressed).toHaveCount(0);
  // A quick tap still shows the state for a moment.
  await touch('pointerdown', 'pointerup');
  await expect.poll(() => probed(page, 'pressed')).toHaveLength(1);
  await expect(anyPressed).toHaveCount(0);
});

test('Trash und All done: zurückgeholte Tasks stehen einmal in der Inbox', async ({
  page,
}, info) => {
  const trashed = unique(info, 'Aus dem Trash');
  const done = unique(info, 'Aus All done');
  // The server decides about these fields only when a Task changes, never when it is created.
  const { id: trashedId } = await newTask(trashed);
  await pb.collection('tasks').update(trashedId, { deleted_at: new Date().toISOString() });
  const { id } = await newTask(done);
  await pb.collection('tasks').update(id, { status: 'done' });
  await signIn(page, email, password);

  const views = [
    { entry: en.appMenu.trash, action: en.trash.restore, title: trashed },
    { entry: en.allDone.title, action: en.task.reopen, title: done },
  ];
  for (const { entry, action, title } of views) {
    await openFromAppMenu(page, info, entry);
    const item = page.getByRole('main').getByRole('listitem').filter({ hasText: title });
    await item.getByRole('button', { name: action, exact: true }).click();
    await expect(item).toHaveCount(0);
    await expect(page.getByRole('main').locator('li').filter({ hasText: title })).toHaveCount(0);
    if (isPhone(info)) {
      await page.getByRole('main').getByRole('link', { name: en.task.back }).click();
    }
    await expectOneLiveRow(page, title);
  }
  expect(await probed(page, 'doubles')).toEqual([]);
});

test('Project view: abgehakte Zeile verschwindet, Undo bringt genau eine zurück', async ({
  page,
}, info) => {
  const projects = pb.collection('projects');
  const project = await projects.create({
    owner: pb.authStore.record?.id,
    name: unique(info, 'Keller'),
    area: 'personal',
  });
  const title = unique(info, 'Regale sortieren');
  const task = await newTask(title, { project: project.id });

  try {
    await signIn(page, email, password);
    await visit(page, `/projects/${project.id}`);
    const listed = page.locator('.project-task-list .task-row').filter({ hasText: title });
    const live = page.locator('.project-task-list .task-row:not([inert])');
    const complete = page
      .getByRole('main')
      .getByRole('button', { name: en.task.completeTask(title), exact: true });

    await complete.click();
    await expect(live.filter({ hasText: title })).toHaveCount(0);
    await expect.poll(() => statusOf(task.id)).toBe('done');
    await undo(page).click();
    await expect(listed).toHaveCount(1);
    await expect(listed).not.toHaveAttribute('inert');
    await expect(complete).toBeEnabled();
    await expect.poll(() => statusOf(task.id)).toBe('open');
    expect(await probed(page, 'doubles')).toEqual([]);
  } finally {
    await pb.collection('tasks').update(task.id, { project: '', status: 'done' });
    await projects.delete(project.id);
  }
});

test('Drücken ist in Subtle auch an überfahrenen und gewählten Knöpfen zu sehen', async ({
  page,
}, info) => {
  test.skip(isPhone(info), 'Maus');
  await useStrength(page, 'subtle');
  await signIn(page, email, password);
  // Pressing takes the focus away from this field.
  await page.getByRole('searchbox').focus();
  const filter = page.getByRole('group', { name: en.areaFilter.label });
  for (const button of [
    page.getByRole('button', { name: en.capture.open }),
    filter.getByRole('button', { name: en.areaFilter.options.all }),
    filter.getByRole('button', { name: en.areaFilter.options.work }),
  ]) {
    const background = () =>
      button.evaluate((element) => getComputedStyle(element).backgroundColor);
    await button.hover();
    await atRest(page);
    const hovered = await background();
    await page.mouse.down();
    await motionsEnd(page);
    expect(await background()).not.toBe(hovered);
    // Released elsewhere, so that nothing happens.
    await page.mouse.move(900, 600);
    await page.mouse.up();
  }
});

test('ein Klick am Rand zählt, auch wenn der Knopf in Strong nachgibt', async ({ page }, info) => {
  test.skip(isPhone(info), 'Maus');
  const title = unique(info, 'Fahrrad flicken');
  await newTask(title);
  await useStrength(page, 'strong');
  await signIn(page, email, password);

  async function clickEdge(element: Locator, side: 'left' | 'right'): Promise<void> {
    const box = (await element.boundingBox())!;
    const x = side === 'left' ? box.x + 2 : box.x + box.width - 2;
    await page.mouse.move(x, box.y + box.height / 2);
    await page.mouse.down();
    await motionsEnd(page);
    await page.mouse.up();
  }

  const link = rows(page, title).getByRole('link');
  for (const side of ['left', 'right'] as const) {
    await clickEdge(link, side);
    await expect(page).toHaveURL(/\/tasks\//);
    await page.getByRole('link', { name: en.inbox.title }).click();
    await expect(page).toHaveURL(/\/$/);
    await atRest(page);
  }
  await clickEdge(page.getByRole('button', { name: en.capture.open }), 'left');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('am Handy gleitet nur ein neuer Bildschirm, nicht die Suche', async ({ page }, info) => {
  test.skip(!isPhone(info), 'Handy');
  const title = unique(info, 'Fenster putzen');
  await newTask(title);
  await signIn(page, email, password);
  await page.evaluate(() => {
    document.addEventListener('animationstart', ({ animationName }) => {
      const { dataset } = document.body;
      if (animationName === 'screen-in') dataset.slides = `${Number(dataset.slides ?? 0) + 1}`;
    });
  });
  await rows(page, title).getByRole('link').click();
  await expect(page.locator('body')).toHaveAttribute('data-slides');
  await page.getByRole('main').getByRole('link', { name: en.task.back }).click();
  await expect(rows(page, title)).toBeVisible();
  await atRest(page);
  const slides = await page.locator('body').getAttribute('data-slides');

  await page.getByRole('searchbox').fill('Fenster');
  await expect(page.getByRole('region', { name: en.search.results })).toBeVisible();
  await page.getByRole('button', { name: en.search.clear }).click();
  await expect(rows(page, title)).toBeVisible();
  await atRest(page);
  expect(await page.locator('body').getAttribute('data-slides')).toBe(slides);
});

test('Project view: nach einem Ladefehler bleibt keine alte Liste stehen', async ({
  page,
}, info) => {
  const project = await pb.collection('projects').create<{ id: string; name: string }>({
    owner: pb.authStore.record?.id,
    name: unique(info, 'Garten'),
    area: 'personal',
    color: 'green',
  });
  const titles = [unique(info, 'Beet anlegen'), unique(info, 'Hecke schneiden')];
  for (const title of titles) await newTask(title, { project: project.id });
  await signIn(page, email, password);
  await page.getByRole('link', { name: new RegExp(`^${en.projects.title}`) }).click();
  await page.getByRole('main').getByRole('link', { name: project.name }).click();
  const lists = page.locator('.project-task-list');
  await expect(lists.locator('.task-row')).toHaveCount(2);

  // Only lists fail; single Tasks can still be saved.
  const listPath = /\/api\/collections\/tasks\/records\?/;
  await page.route(listPath, (route) => route.abort());
  await lists.getByRole('button', { name: en.task.completeTask(titles[0]) }).click();
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible({ timeout: 20_000 });
  await expect(lists).toHaveCount(0);
  await page.unroute(listPath);
  await page.getByRole('main').getByRole('button', { name: en.inbox.retry }).first().click();
  await expect(lists).toHaveCount(1);
  await expect(lists.locator('.task-row:not([inert])')).toHaveCount(1);
});

async function openForComplete(page: Page, id: string): Promise<Locator> {
  await signIn(page, email, password);
  await visit(page, `/tasks/${id}`);
  const button = page.getByRole('button', { name: en.task.complete, exact: true });
  await expect(button).toBeVisible();
  await atRest(page);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  return button;
}

test('Complete in Task view keeps its position, saves once and accepts Undo', async ({
  page,
}, info) => {
  const task = await newTask(unique(info, 'Review'));
  const button = await openForComplete(page, task.id);
  const before = await button.boundingBox();
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && request.url().includes(task.id)) writes++;
  });
  await button.evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });
  await expect(button.locator('svg')).toBeVisible();
  await page.clock.runFor(200);
  await expect(page.locator('.task-status .status-pill')).toHaveText(en.task.done);
  expect(await button.boundingBox()).toEqual(before);
  await expect(page.getByRole('button', { name: en.move.title, exact: true })).toBeDisabled();
  await expect(toast(page, en.toast.completed)).toBeVisible();
  await expect.poll(() => statusOf(task.id)).toBe('done');
  expect(writes).toBe(1);
  await undo(page).click();
  await expect.poll(() => statusOf(task.id)).toBe('open');
  await page.clock.fastForward(900);
  await expect(page).toHaveURL(`/tasks/${task.id}`);
  await expect(button).toBeEnabled();
  await expect(button.locator('svg')).toHaveCount(0);
});

test('Complete in Task view restores the button on failure', async ({ page }, info) => {
  const task = await newTask(unique(info, 'Retry'));
  await signIn(page, email, password);
  await visit(page, `/tasks/${task.id}`);
  await page.route('**/collections/tasks/records/' + task.id + '**', (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  const button = page.getByRole('button', { name: en.task.complete, exact: true });
  await button.click();
  await expect(page.getByText(en.toast.notSaved)).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(page).toHaveURL(`/tasks/${task.id}`);
});

for (const strength of [...strengths, 'reduced']) {
  test(`Complete in Task view shows the check before leaving (${strength})`, async ({
    page,
  }, info) => {
    const next = await newTask(unique(info, 'Next'));
    const task = await newTask(unique(info, 'Finish'));
    await useStrength(page, strength === 'reduced' ? 'strong' : strength);
    if (strength === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
    const button = await openForComplete(page, task.id);
    await button.press('Enter');
    const check = button.locator('svg');
    await expect(check).toBeVisible();
    if (strength === 'reduced') {
      expect(await button.evaluate((e) => e.getAnimations({ subtree: true }).length)).toBe(0);
      await expect(check.locator('path')).toHaveCSS('stroke-dashoffset', '0px');
    }
    await page.clock.runFor(600);
    await expect(page).toHaveURL(`/tasks/${task.id}`);
    await expect(button).toBeFocused();
    await page.clock.runFor(200);
    await expect(page).toHaveURL(isPhone(info) ? '/' : `/tasks/${next.id}`);
    if (!isPhone(info)) await expect(button).toBeFocused();
  });
}

test('Complete in Task view accepts Undo before the save returns', async ({ page }, info) => {
  const task = await newTask(unique(info, 'Slow save'));
  await signIn(page, email, password);
  await visit(page, `/tasks/${task.id}`);
  const button = page.getByRole('button', { name: en.task.complete, exact: true });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/collections/tasks/records/' + task.id + '**', async (route) => {
    if (route.request().method() === 'PATCH') await waiting;
    await route.continue();
  });
  await button.click();
  try {
    await undo(page).click();
    await expect(button).toBeVisible();
    await expect(button.locator('svg')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(button).toBeEnabled();
  await expect.poll(() => statusOf(task.id)).toBe('open');
  await expect(page).toHaveURL(`/tasks/${task.id}`);
});

test('Complete in Task view respects another navigation', async ({ page }, info) => {
  const other = await newTask(unique(info, 'Other'));
  await newTask(unique(info, 'Next'));
  const task = await newTask(unique(info, 'First'));
  const button = await openForComplete(page, task.id);
  await button.click();
  if (isPhone(info)) await page.getByRole('link', { name: en.task.back }).click();
  await page.getByRole('link', { name: String(other.title), exact: true }).click();
  await page.clock.fastForward(900);
  await expect(page).toHaveURL(`/tasks/${other.id}`);
  await expect(button).toBeEnabled();
});

test('Complete skips a second task checked in the Inbox during the animation', async ({
  page,
}, info) => {
  test.skip(isPhone(info), 'The Inbox is next to the Task only on desktop');
  const next = await newTask(unique(info, 'Next'));
  const second = await newTask(unique(info, 'Second'));
  const first = await newTask(unique(info, 'First'));
  const button = await openForComplete(page, first.id);
  await button.click();
  await page.clock.runFor(150);
  await completeButton(page, String(second.title)).click();
  await page.clock.runFor(550);
  await expect(page).toHaveURL(`/tasks/${next.id}`);
});

for (const navigateAway of [false, true]) {
  test(`Complete fails after leaving the task (another navigation: ${navigateAway})`, async ({
    page,
  }, info) => {
    const other = await newTask(unique(info, 'Other'));
    const next = await newTask(unique(info, 'Next'));
    const task = await newTask(unique(info, 'Retry'));
    // Once in #145 `Other` opened instead of `Next`, never again in 500 runs. If it happens with these times in order,
    // the app is wrong, otherwise the clock of the server was set back in between.
    const arrived = [other, next, task].map((record) => String(record.inbox_at));
    expect(arrived).toEqual(arrived.toSorted());
    const button = await openForComplete(page, task.id);
    let fail!: () => void;
    const waiting = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route('**/collections/tasks/records/' + task.id + '**', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      await waiting;
      await route.abort();
    });
    try {
      await button.click();
      await page.clock.runFor(800);
      await expect(page).toHaveURL(isPhone(info) ? '/' : `/tasks/${next.id}`);
      if (navigateAway) {
        await page.getByRole('link', { name: String(other.title), exact: true }).click();
        await expect(page).toHaveURL(`/tasks/${other.id}`);
      }
    } finally {
      fail();
    }
    await expect(page.getByText(en.toast.notSaved)).toBeVisible();
    await page.clock.runFor(100);
    await expect(page).toHaveURL(`/tasks/${navigateAway ? other.id : task.id}`);
    await expect(button).toBeEnabled();
  });
}
