/// <reference lib="dom" />

import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { signIn } from './sign-in';

const email = process.env.TASKROOM_E2E_EMAIL ?? '';
const password = process.env.TASKROOM_E2E_PASSWORD ?? '';
const shots = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

const workshop = 'Werkstatt einrichten';
const storage = 'Lager aufräumen';
const measure = 'Grundriss ausmessen';
const paint = 'Boden streichen';
const inventory = 'Inventarliste schreiben';
const electrician = 'Zusage vom Elektriker';
const chooseShelves = 'Regale aussuchen';
const buildShelves = 'Regale aufbauen';
const outlets = 'Steckdosen prüfen';
const workbench = 'Werkbank aufstellen';

const available = [measure, paint, inventory];
const blocked = [chooseShelves, buildShelves, outlets, workbench];
const projectSteps = [...available, ...blocked, electrician];

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const inboxOn = (page: Page) => page.locator('section[aria-labelledby="inbox-heading"]');
const titles = (list: Locator) => list.locator('.task-row-content > .task-row-title');
const projectLink = (main: Locator, name: string) =>
  main.getByRole('link').filter({ has: main.page().getByText(name, { exact: true }) });
const row = (list: Locator, title: string) =>
  list.getByRole('listitem').filter({ has: list.page().getByText(title, { exact: true }) });

// Alle fünf Szenarien aus der M5-Spec laufen mit denselben Tasks und zwei getrennten Anmeldungen.
test('Abnahme M5: am PC anlegen, am Handy weitermachen, am PC wiederfinden', async ({
  page: pc,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(60_000);

  const pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  const projects = pb.collection('projects');
  const tasks = pb.collection('tasks');
  const createdProjects: string[] = [];
  const phoneContext = await browser.newContext({
    ...(info.project.name === 'webkit-desktop' ? devices['iPhone 13'] : { hasTouch: true }),
    baseURL,
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });

  const sidebar = pc.getByRole('navigation', { name: en.inbox.title });
  const main = pc.getByRole('main');
  const inspector = main.getByRole('complementary', { name: en.inspector.title });
  const details = inspector.locator('.task-details');
  const steps = main.locator('.project-task-list');
  const shot = (page: Page, name: string) =>
    page.screenshot({
      path: `${shots}/${info.project.name}-57-${name}.png`,
      animations: 'disabled',
    });

  async function createProject(name: string) {
    await sidebar.getByRole('link', { name: /^Projects/ }).click();
    await button(main, en.projects.create).click();
    const dialog = pc.getByTestId('project-dialog');
    await dialog.getByLabel(en.projects.name).fill(name);
    await dialog.getByRole('radio', { name: en.areaFilter.options.side_projects }).check();
    await button(dialog, en.projects.create).click();
    const link = projectLink(main, name);
    await expect(link).toHaveAttribute('href', /^\/projects\/[^/]+$/);
    const id = (await link.getAttribute('href'))!.split('/').at(-1)!;
    createdProjects.push(id);
    return id;
  }

  async function openProjectTask(title: string) {
    await row(steps, title).getByRole('link').click();
    await expect(button(main, en.task.rename)).toHaveText(title);
  }

  async function backToWorkshop() {
    await main
      .locator('.task-breadcrumb')
      .getByRole('link', { name: workshop, exact: true })
      .click();
  }

  async function addBlockers(title: string, ...blockers: string[]) {
    await openProjectTask(title);
    await button(inspector, en.details.title).click();
    for (const blocker of blockers) {
      await button(details, en.blockers.add).click();
      await button(region(pc, en.blockers.by), blocker).click();
      await expect(details.getByRole('link', { name: blocker, exact: true })).toBeVisible();
    }
    await backToWorkshop();
  }

  async function expectWorkshopGroups(page: Page) {
    const inbox = inboxOn(page);
    const blockedGroup = region(page, en.blockers.blocked);
    const waiting = region(page, en.move.waiting);
    await expect(titles(inbox)).toHaveText([...available].reverse());
    await button(blockedGroup, 'Blocked 4').click();
    await expect(titles(blockedGroup)).toHaveText(blocked);
    await button(waiting, 'Waiting 1').click();
    await expect(titles(waiting)).toHaveText([electrician]);
  }

  try {
    await signIn(pc, email, password);
    const workshopId = await test.step('1 · PC: Werkstatt anlegen und Tasks zuordnen', async () => {
      const id = await createProject(workshop);
      await projectLink(main, workshop).click();
      const addTask = main.getByRole('textbox', { name: en.projects.addTask });
      for (const title of [...available, electrician, ...blocked]) {
        await addTask.fill(title);
        await addTask.press('Enter');
        await expect(row(steps, title)).toBeVisible();
        await expect(addTask).toHaveValue('');
      }

      await openProjectTask(electrician);
      await button(inspector, en.move.title).click();
      await button(region(pc, en.move.title), en.move.waiting).click();
      await backToWorkshop();
      await addBlockers(chooseShelves, measure);
      await addBlockers(buildShelves, chooseShelves, paint);
      await addBlockers(outlets, electrician);
      await addBlockers(workbench, buildShelves, outlets);

      await expect(titles(steps)).toHaveText(projectSteps);
      await expectWorkshopGroups(pc);
      return id;
    });

    await test.step('2 · Handy: Blocker abhaken, freigewordene Task sehen und Undo', async () => {
      const phone = await phoneContext.newPage();
      await signIn(phone, email, password);
      await expectWorkshopGroups(phone);
      const inbox = inboxOn(phone);
      const blockedGroup = region(phone, en.blockers.blocked);
      const measureTask = await tasks.getFirstListItem(
        pb.filter('project = {:project} && title = {:title}', {
          project: workshopId,
          title: measure,
        }),
      );
      const savedStatus = async () =>
        (await tasks.getOne<{ status: string }>(measureTask.id)).status;

      await button(inbox, en.task.completeTask(measure)).click();
      await expect(titles(inbox)).toHaveText([chooseShelves, inventory, paint]);
      await expect(titles(blockedGroup)).toHaveText(blocked.slice(1));
      await expect.poll(savedStatus).toBe('done');
      await button(phone, en.toast.undo).click();
      await expect(titles(blockedGroup)).toHaveText(blocked);
      await expect(titles(inbox)).toHaveText([...available].reverse());
      await expect.poll(savedStatus).toBe('open');
      await phone.mouse.move(0, 0);
      await shot(phone, 'phone-inbox');
    });

    await test.step('3 · PC: Nach Undo alle Schritte wiederfinden und Kreis abweisen', async () => {
      await pc.reload();
      await expect(titles(steps)).toHaveText(projectSteps);
      await expectWorkshopGroups(pc);
      await openProjectTask(measure);
      await button(inspector, en.details.title).click();
      await button(details, en.blockers.add).click();
      const picker = region(pc, en.blockers.by);
      const loop = picker.getByRole('button').filter({ hasText: workbench });
      await expect(loop).toBeDisabled();
      await expect(loop.getByText(en.blockers.loop)).toBeVisible();
      await pc.keyboard.press('Escape');
      await backToWorkshop();
    });

    await test.step('4 · PC: Regale aufbauen heute fällig, Boden streichen hält auf', async () => {
      await openProjectTask(buildShelves);
      await button(inspector, en.details.title).click();
      await button(details, en.dueDate.field).click();
      await button(region(pc, en.dueDate.field), en.task.today).click();
      await expect(row(inboxOn(pc), paint)).toContainText(en.blockers.due(1, 'today'));
      await backToWorkshop();
      await expect(row(steps, buildShelves)).toContainText(en.dueDate.today);
      await expect(row(steps, paint)).toContainText(en.blockers.due(1, 'today'));
      await pc.mouse.move(0, 0);
      await shot(pc, 'pc-project');
    });

    await test.step('5 · PC: Move in anderes Project warnt, Cancel lässt alle Verbindungen stehen', async () => {
      await createProject(storage);
      await projectLink(main, workshop).click();
      await openProjectTask(buildShelves);
      await button(inspector, en.move.title).click();
      const move = region(pc, en.move.title);
      await button(move, storage).click();
      await expect(move.getByText(en.move.removes(3), { exact: true })).toBeVisible();
      await button(move, en.move.cancel).click();
      await expect(move.getByText(en.move.removes(3), { exact: true })).toHaveCount(0);

      await pc.reload();
      await expect(button(main, en.task.rename)).toHaveText(buildShelves);
      await expect(
        main.locator('.task-breadcrumb').getByRole('link', { name: workshop }),
      ).toBeVisible();
      await button(inspector, en.details.title).click();
      await expect(details.getByRole('link')).toHaveText([chooseShelves, paint, workbench]);
      await backToWorkshop();
      await expect(titles(steps)).toHaveText(projectSteps);
    });
  } finally {
    await phoneContext.close();
    for (const project of createdProjects) {
      const records = await tasks.getFullList({
        filter: pb.filter('project = {:project}', { project }),
      });
      for (const { id } of records) {
        await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
      }
      await projects.delete(project);
    }
  }
});
