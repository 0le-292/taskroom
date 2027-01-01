/// <reference lib="dom" />

import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { atRest } from './at-rest';
import { finger } from './finger';
import { visit } from './requests';
import { signIn } from './sign-in';

/**
 * Angefangene Fenster zum Anlegen (#147) mit echtem Wegwischen im Handy-Format, am PC mit Esc. Der echte Server hat
 * den Eintrag schon, nur die Antwort ging verloren: Der zweite Versuch darf keinen zweiten anlegen.
 */

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const phone = (info: TestInfo) => info.project.name.includes('phone');
let pb: PocketBase;
let project: string;

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  const { record } = await pb.collection('users').authWithPassword(email, password);
  ({ id: project } = await pb
    .collection('projects')
    .create({ owner: record.id, name: 'Werkstatt', area: 'personal' }));
});
test.afterEach(async () => {
  // Boards, Columns, Matrices and Timelines go with their Project.
  await pb.collection('projects').delete(project);
  for (const collection of ['teps', 'projects'] as const) {
    for (const { id } of await entries(collection)) await pb.collection(collection).delete(id);
  }
});

type Collection = 'projects' | 'teps' | 'boards' | 'matrices' | 'timelines' | 'columns';

/** What this test has created through the window. */
const entries = (collection: Collection) =>
  pb.collection(collection).getFullList({
    filter: `${collection === 'teps' ? 'title' : 'name'} = "Garten"`,
  });

interface Kind {
  path: () => string;
  title: string;
  collection: Collection;
  open: (page: Page, info: TestInfo) => Promise<void>;
  /** What has to be chosen besides the name. */
  choose?: (page: Page) => Promise<void>;
}

const entry = (page: Page, info: TestInfo, name: string) =>
  page.getByRole(phone(info) ? 'button' : 'menuitem', { name, exact: true });
const addTool = (tool: string) => async (page: Page, info: TestInfo) => {
  await page.getByRole('button', { name: en.boards.addTool }).click();
  await entry(page, info, tool).click();
};
const view = () => `/projects/${project}`;

const kinds: Kind[] = [
  {
    path: () => '/projects',
    title: en.projects.create,
    collection: 'projects',
    open: (page) => page.getByRole('button', { name: en.projects.create }).first().click(),
    choose: (page) =>
      page.getByRole('radio', { name: en.areaFilter.options.work, exact: true }).check(),
  },
  {
    path: () => '/teps',
    title: en.teps.create,
    collection: 'teps',
    open: (page) => page.getByRole('button', { name: en.teps.create }).click(),
  },
  {
    path: view,
    title: en.boards.newBoard,
    collection: 'boards',
    open: addTool(en.details.board),
  },
  {
    path: view,
    title: en.boards.tools.matrix.create,
    collection: 'matrices',
    open: addTool(en.boards.tools.matrix.name),
  },
  {
    path: view,
    title: en.boards.tools.timeline.create,
    collection: 'timelines',
    open: addTool(en.boards.tools.timeline.name),
  },
  {
    path: view,
    title: en.boards.newColumn,
    collection: 'columns',
    open: async (page, info) => {
      await page.getByRole('button', { name: en.boards.boardActions('Umbau') }).click();
      await entry(page, info, en.boards.newColumn).click();
    },
  },
];

for (const { path, title, collection, open, choose } of kinds) {
  test(`${title}: bleibt beim Schließen stehen und entsteht auch nach verlorener Antwort nur einmal`, async ({
    page,
  }, info) => {
    if (collection === 'columns') {
      await pb.send('/api/taskroom/boards', {
        method: 'POST',
        body: { id: 'board1470000000', project, name: 'Umbau', columns: en.boards.defaultColumns },
      });
    }
    await signIn(page, email, password);
    await visit(page, path());
    if (collection === 'columns') await page.getByRole('tab', { name: 'Umbau' }).click();

    const dialog = page.getByRole('dialog', { name: title, exact: true });
    const name = dialog.getByRole('textbox').first();
    const save = dialog.getByRole('button', { name: en.projects.save, exact: true });
    const leave = async () => {
      await atRest(page);
      if (phone(info)) await finger(dialog.getByRole('heading', { name: title }), 600);
      else await name.press('Escape');
      await expect(dialog).toHaveCount(0);
    };

    await open(page, info);
    const fresh = await name.inputValue();
    await name.fill('Garten');
    await choose?.(page);
    await leave();
    await open(page, info);
    await expect(name).toHaveValue('Garten');

    // The server stores it, but no answer comes back, nor to the question whether it has arrived.
    const aboutEntry = new RegExp(
      `/api/(collections/${collection}/records(/|$)|taskroom/${collection}$)`,
    );
    const loseAnswer = async (route: Route) => {
      if (route.request().method() === 'POST') await route.fetch();
      await route.abort();
    };
    await page.route(aboutEntry, loseAnswer);
    await save.click();
    await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
    await page.unroute(aboutEntry);
    if (collection === 'timelines') {
      // A project has only one. Once it is known to be there, its window does not open again.
      await save.click();
      await expect(dialog).toHaveCount(0);
      expect(await entries(collection)).toHaveLength(1);
      await page.getByRole('button', { name: en.boards.addTool }).click();
      await expect(entry(page, info, en.boards.tools.matrix.name)).toBeVisible();
      await expect(entry(page, info, en.boards.tools.timeline.name)).toHaveCount(0);
      return;
    }
    await leave();

    await open(page, info);
    await expect(name).toHaveValue('Garten');
    await expect(dialog.getByRole('alert')).toHaveText(en.toast.notSaved);
    await save.click();
    await expect(dialog).toHaveCount(0);
    expect(await entries(collection)).toHaveLength(1);

    if (collection === 'columns') await page.getByRole('tab', { name: 'Umbau' }).click();
    await open(page, info);
    await expect(name).toHaveValue(fresh);
    await name.fill('Keller');
    await dialog.getByRole('button', { name: en.projects.cancel }).click();
    await open(page, info);
    await expect(name).toHaveValue(fresh);
  });
}
