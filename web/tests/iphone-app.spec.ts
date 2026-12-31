import { expect, test, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { visit } from './requests';
import { signIn } from './sign-in';

/**
 * Tipp auf eine Task oder einen TEP im Widget der iPhone-App (Spec M7 und M9, je User Story 13), so ausgelöst wie in der Hülle
 * (`ios/App/WebView.swift`). Alles Übrige prüft der iPhone-Simulator (`ios/UITests`).
 */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const tapInWidget = (page: Page, id: string) =>
  page.evaluate((task) => {
    const { taskroomApp } = window as unknown as {
      taskroomApp: { openTask: (id: string) => void };
    };
    taskroomApp.openTask(task);
  }, id);

const tapTepInWidget = (page: Page) =>
  page.evaluate(() => {
    const { taskroomApp } = window as unknown as { taskroomApp: { openTeps: () => void } };
    taskroomApp.openTeps();
  });

test('Ein Tipp im Widget öffnet die Task vor offenen Fenstern und verliert keinen Text', async ({
  page,
  baseURL,
}, info) => {
  const pb = new PocketBase(baseURL);
  const { record: user } = await pb.collection('users').authWithPassword(email, password);
  const title = `Aus dem Widget ${info.project.name}`;
  const task = await pb.collection('tasks').create({
    owner: user.id,
    title,
    status: 'open',
    availability: 'available',
  });

  try {
    await signIn(page, email, password);
    const opened = page.getByRole('button', { name: en.task.rename(title) });

    await page.getByRole('button', { name: en.capture.open }).click();
    await expect(page.getByTestId('capture')).toBeVisible();
    await tapInWidget(page, task.id);
    await expect(opened).toBeVisible();
    await expect(page.getByTestId('capture')).toHaveCount(0);

    await visit(page, '/projects');
    await page.getByRole('button', { name: en.projects.create }).click();
    const dialog = page.getByTestId('project-dialog');
    const name = dialog.getByLabel(en.projects.name);
    await name.fill('Angefangen');
    await tapInWidget(page, task.id);
    await expect(name).toHaveValue('Angefangen');
    await expect(opened).toHaveCount(0);
    await name.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opened).toBeVisible();

    const teps = page.getByRole('heading', { name: en.teps.title, exact: true });
    await tapTepInWidget(page);
    await expect(teps).toBeVisible();

    await page.getByRole('button', { name: en.teps.create }).click();
    const tepTitle = page.getByTestId('tep-dialog').getByLabel(en.teps.field);
    await tepTitle.fill('Angefangen');
    await tapTepInWidget(page);
    await expect(tepTitle).toHaveValue('Angefangen');
    await tepTitle.press('Escape');
    await expect(tepTitle).toHaveCount(0);
    await expect(teps).toBeVisible();
  } finally {
    // Die Inbox für den nächsten Test leeren; endgültig löschen darf nur der Server.
    await pb.collection('tasks').update(task.id, { status: 'done' });
  }
});

test('App icon steht nur in der iPhone-App in den Settings und zeigt, was iOS meldet', async ({
  page,
}, info) => {
  test.skip(!info.project.name.includes('phone'), 'Nur im Handy-Format');
  await signIn(page, email, password);
  await visit(page, '/settings');
  const setting = page.getByRole('group', { name: en.settings.appIcon, exact: true });
  await expect(page.getByRole('group', { name: en.settings.appearance })).toBeVisible();
  await expect(setting).toHaveCount(0);

  // Steht für die Hülle (`ios/App/WebView.swift`): Sie antwortet immer mit dem gesetzten Symbol.
  await page.addInitScript(() => {
    let icon = 'lines';
    let appearance = 'automatic';
    Object.defineProperty(window, 'webkit', {
      value: {
        messageHandlers: {
          appIcon: { postMessage: (wish: string) => Promise.resolve((icon = wish || icon)) },
          appIconAppearance: {
            postMessage: (wish: string) => Promise.resolve((appearance = wish || appearance)),
          },
        },
      },
    });
  });
  await page.reload();
  const choice = (name: string) => setting.getByRole('button', { name, exact: true });
  await expect(choice(en.settings.appIcons.lines)).toHaveAttribute('aria-pressed', 'true');
  await choice(en.settings.appIcons.t).click();
  await expect(choice(en.settings.appIcons.t)).toHaveAttribute('aria-pressed', 'true');
  await expect(choice(en.settings.appIcons.lines)).toHaveAttribute('aria-pressed', 'false');
  const appearanceSetting = page.getByRole('group', { name: en.settings.appIconAppearance });
  const { automatic, dark } = en.settings.appIconAppearances;
  await expect(appearanceSetting.getByRole('button', { name: automatic })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await appearanceSetting.getByRole('button', { name: dark }).click();
  await expect(appearanceSetting.getByRole('button', { name: dark })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  for (const appearance of ['light', 'dark'] as const) {
    await page
      .getByRole('button', { name: en.settings.appearances[appearance], exact: true })
      .click();
    await appearanceSetting.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `${shots}/103-${info.project.name}-${appearance}.png`,
      animations: 'disabled',
    });
  }
});
