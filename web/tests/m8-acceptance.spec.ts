/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { newPhoneContext } from './phone';
import { requestsDone, visit } from './requests';
import { signIn } from './sign-in';

/**
 * Abnahme M8 als ein Ablauf auf zwei getrennt angemeldeten Geräten: ein Project mit Symbol und Farbe, derselbe
 * Fortschritt am PC und am Handy, danach auf jedem Gerät ein eigenes Aussehen. Klickliste: docs/abnahme/m8.md.
 * Die Abläufe von M3 bis M6 laufen zusätzlich im dunklen Aussehen (playwright.config.ts).
 */
const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';
const copy = en.settings;

const garden = 'Schrebergarten';
const bed = 'Hochbeet bauen';
const seeds = 'Saatgut bestellen';
const lawn = 'Rasen mähen';
const items = ['Maße festlegen', 'Bretter kaufen', 'Erde bestellen', 'Kräuter pflanzen'] as const;

const transparent = 'rgba(0, 0, 0, 0)';
const defaults = {
  colorStrength: 'normal',
  appearance: 'light',
  accentColor: 'rust',
  columnStyle: 'panels',
  animationStrength: 'normal',
};

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const row = (page: Page, title: string) =>
  page.locator('.sidebar .task-row').filter({ has: page.getByText(title, { exact: true }) });
const checklist = (page: Page) => page.getByRole('region', { name: en.checklist.title });
const heading = (page: Page) => page.getByRole('main').locator('.project-heading');
const block = (page: Page) =>
  page
    .getByRole('main')
    .locator('.project-row')
    .filter({ has: page.getByRole('link', { name: garden, exact: true }) });

/** What the page shows right now. `System` appears as the look it stands for. */
async function expectLook(page: Page, look: typeof defaults) {
  await expect
    .poll(() => page.evaluate(() => ({ ...document.documentElement.dataset })))
    .toMatchObject(look);
}

/** The bar and the numbers beside it must agree. */
async function expectProgress(scope: Locator, done: number, total: number) {
  await expect(scope.getByText(en.projects.openCount(total - done), { exact: true })).toBeVisible();
  await expect(scope.getByText(en.projects.progress(done, total), { exact: true })).toBeVisible();
  await expect(scope.locator('.progress-bar > span')).toHaveCount(total);
  await expect(scope.locator('.progress-bar > [data-done]')).toHaveCount(done);
}

async function expectNoProgress(scope: Locator, open: number) {
  await expect(scope.getByText(en.projects.openCount(open), { exact: true })).toBeVisible();
  await expect(scope.getByText(/ done$/)).toHaveCount(0);
  await expect(scope.locator('.progress-bar')).toHaveCount(0);
}

const setting = (page: Page, group: string) =>
  page.getByRole('group', { name: group, exact: true });

async function choose(page: Page, group: string, name: string) {
  await button(setting(page, group), name).click();
  await expectChosen(page, group, name);
}

async function expectChosen(page: Page, group: string, name: string) {
  await expect(setting(page, group).getByRole('button', { pressed: true })).toHaveText(name);
}

async function reload(page: Page) {
  await requestsDone(page);
  await page.reload();
}

test('Abnahme M8: ein Project auf zwei Geräten, jedes mit eigenem Aussehen', async ({
  page: pc,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(90_000);

  const pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const named = pb.filter('name = {:name}', { name: garden });
  const phoneContext = await newPhoneContext(browser, info);
  const shot = async (page: Page, name: string) => {
    if (page === pc) await page.mouse.move(5, 5);
    await requestsDone(page);
    await atRest(page);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: `${shots}/${info.project.name}-104-${name}.png` });
  };

  try {
    const phone = await phoneContext.newPage();
    const main = pc.getByRole('main');
    const phoneMain = phone.getByRole('main');

    await test.step('1 · PC: Project mit Symbol und Farbe, Tasks und Checklist', async () => {
      await signIn(pc, email, password);
      await expectLook(pc, defaults);
      await pc
        .getByRole('navigation')
        .getByRole('link', { name: /^Projects/ })
        .click();
      await button(main, en.projects.create).click();
      const dialog = pc.getByTestId('project-dialog');
      await dialog.getByRole('textbox', { name: en.projects.name, exact: true }).fill(garden);
      await dialog.getByRole('radio', { name: en.areaFilter.options.personal }).check();
      await dialog.getByRole('radio', { name: en.projects.colors.lime }).check();
      await dialog.getByPlaceholder(en.projects.searchSymbols).fill('sprout');
      await button(dialog, 'sprout').click();
      await expect(dialog.getByLabel(en.projects.showProgress)).toBeChecked();
      await button(dialog, en.projects.save).click();
      await expect(dialog).toBeHidden();
      await expect(block(pc)).toHaveAttribute('data-project-color', 'lime');
      await expect(block(pc).locator('[data-symbol="lucide:sprout"]')).toBeVisible();

      await block(pc).getByRole('link', { name: garden, exact: true }).click();
      const addTask = main.getByRole('textbox', { name: en.projects.addTask });
      for (const title of [bed, seeds, lawn]) {
        await addTask.fill(title);
        await addTask.press('Enter');
        await expect(row(pc, title)).toBeVisible();
        await expect(addTask).toHaveValue('');
      }
      await expectProgress(heading(pc), 0, 3);

      await row(pc, bed).getByRole('link').click();
      await button(main, en.checklist.add).click();
      const addItem = checklist(pc).getByRole('textbox', {
        name: en.checklist.addItem,
        exact: true,
      });
      for (const title of items) {
        await addItem.fill(title);
        await addItem.press('Enter');
        await expect(checklist(pc).getByRole('checkbox', { name: title })).toBeVisible();
      }
      await checklist(pc).getByRole('checkbox', { name: items[0] }).click();
      await expect(checklist(pc).locator('.checklist-count')).toHaveText('1 of 4');
      await expect(row(pc, bed).locator('.progress-bar')).toHaveAccessibleName('1 of 4');
      await main
        .locator('.task-breadcrumb')
        .getByRole('link', { name: garden, exact: true })
        .click();
      await expectProgress(heading(pc), 0, 3);
    });

    await test.step('2 · Handy: abhaken, der Balken stimmt auf beiden Geräten', async () => {
      await signIn(phone, email, password);
      await expect(row(phone, bed)).toHaveAttribute('data-project-color', 'lime');
      await expect(row(phone, bed).locator('[data-symbol="lucide:sprout"]')).toBeVisible();
      await expect(row(phone, bed).locator('.progress-bar')).toHaveAccessibleName('1 of 4');
      await row(phone, bed).getByRole('link').click();
      await checklist(phone).getByRole('checkbox', { name: items[1] }).click();
      await expect(checklist(phone).locator('.checklist-count')).toHaveText('2 of 4');
      await phoneMain.getByRole('link', { name: en.task.back }).click();
      await expect(row(phone, bed).locator('.progress-bar')).toHaveAccessibleName('2 of 4');

      await phone
        .getByRole('navigation')
        .getByRole('link', { name: /^Projects/ })
        .click();
      await expectProgress(block(phone), 0, 3);
      await block(phone).getByRole('link', { name: garden, exact: true }).click();
      await button(phoneMain.locator('.project-task-list'), en.task.completeTask(seeds)).click();
      await expectProgress(heading(phone), 1, 3);

      // The PC has had the project open the whole time and follows without a reload.
      await expectProgress(heading(pc), 1, 3);
      const listed = main.locator('.project-task-list .task-row').filter({ hasText: bed });
      await expect(listed.locator('.progress-bar')).toHaveAccessibleName('2 of 4');
      await reload(pc);
      await expectProgress(heading(pc), 1, 3);
      await expect(row(pc, bed).locator('.progress-bar')).toHaveAccessibleName('2 of 4');
      await shot(pc, 'pc-project');
    });

    await test.step('3 · Handy: Balken abschalten, er fehlt auf beiden Geräten', async () => {
      const actions = en.projects.actions(garden);
      await button(phoneMain, actions).click();
      await button(phone.getByRole('dialog', { name: actions }), en.projects.edit).click();
      const dialog = phone.getByTestId('project-dialog');
      await dialog.getByLabel(en.projects.showProgress).uncheck();
      await button(dialog, en.projects.save).click();
      await expect(dialog).toBeHidden();
      await expectNoProgress(heading(phone), 2);
      await expectNoProgress(heading(pc), 2);
      await reload(pc);
      await expectNoProgress(heading(pc), 2);
      // Only the bar of the project is off, its look and the bars of its tasks stay.
      await expect(row(pc, bed).locator('.progress-bar')).toHaveAccessibleName('2 of 4');
      expect(await projects.getFirstListItem(named)).toMatchObject({
        color: 'lime',
        symbol: 'lucide:sprout',
        hide_progress: true,
      });
    });

    const pcLook = {
      colorStrength: 'strong',
      appearance: 'dark',
      accentColor: 'blue',
      columnStyle: 'lines',
      animationStrength: 'subtle',
    };
    async function expectPcLook() {
      await expectLook(pc, pcLook);
      await expectChosen(pc, copy.colorStrength, copy.strengths.strong);
      await expectChosen(pc, copy.appearance, copy.appearances.dark);
      await expectChosen(pc, copy.accentColor, copy.accentColors.blue);
      await expectChosen(pc, copy.columnStyle, copy.columnStyles.lines);
      await expectChosen(pc, copy.animationStrength, copy.strengths.subtle);
      await expect(pc.locator('html')).toHaveCSS('background-color', 'rgb(22, 22, 22)');
      await expect(row(pc, bed)).not.toHaveCSS('background-color', transparent);
      await expect(pc.locator('.new-task')).toHaveCSS('background-color', 'rgb(130, 168, 245)');
    }

    await test.step('4 · PC: jede Einstellung wechseln, das Handy bleibt, wie es war', async () => {
      await button(pc, en.appMenu.open).click();
      await pc.getByRole('menuitem', { name: copy.title }).click();
      await expect(row(pc, bed)).toHaveCSS('background-color', transparent);
      await choose(pc, copy.colorStrength, copy.strengths.strong);
      await choose(pc, copy.appearance, copy.appearances.dark);
      await choose(pc, copy.accentColor, copy.accentColors.blue);
      await choose(pc, copy.columnStyle, copy.columnStyles.lines);
      await choose(pc, copy.animationStrength, copy.strengths.subtle);
      await expectPcLook();
      await reload(pc);
      await expectPcLook();
      await shot(pc, 'pc-settings');

      await visit(phone, '/');
      await expect(row(phone, bed)).toHaveCSS('background-color', transparent);
      await expectLook(phone, defaults);
      await expect(phone.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(phone.locator('.capture-fab')).toHaveCSS('background-color', 'rgb(180, 82, 43)');
      await shot(phone, 'phone-inbox');
    });

    await test.step('5 · Handy: eigene Auswahl, der PC behält seine', async () => {
      await button(phone, en.appMenu.open).click();
      await button(phone.getByRole('dialog', { name: en.appMenu.title }), copy.title).click();
      await expect(setting(phone, copy.appearance)).toBeVisible();
      await expect(setting(phone, copy.columnStyle)).toHaveCount(0);

      // `Light` stays light at night, only `System` follows the device.
      await phone.emulateMedia({ colorScheme: 'dark' });
      await expectLook(phone, defaults);
      await choose(phone, copy.colorStrength, copy.strengths.subtle);
      await choose(phone, copy.appearance, copy.appearances.system);
      await choose(phone, copy.animationStrength, copy.strengths.strong);
      const phoneLook = {
        ...defaults,
        colorStrength: 'subtle',
        appearance: 'dark',
        animationStrength: 'strong',
      };
      await expectLook(phone, phoneLook);
      await reload(phone);
      await expectLook(phone, phoneLook);
      await expectChosen(phone, copy.colorStrength, copy.strengths.subtle);
      await expectChosen(phone, copy.appearance, copy.appearances.system);
      await expectChosen(phone, copy.accentColor, copy.accentColors.rust);
      await expectChosen(phone, copy.animationStrength, copy.strengths.strong);
      await phone.emulateMedia({ colorScheme: 'light' });
      await expectLook(phone, { ...phoneLook, appearance: 'light' });

      await reload(pc);
      await expectPcLook();
    });
  } finally {
    await phoneContext.close();
    for (const { id: project } of await projects.getFullList({ filter: named })) {
      const filter = pb.filter('project = {:project}', { project });
      for (const { id } of await tasks.getFullList({ filter })) {
        await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
      }
      await projects.delete(project);
    }
  }
});
