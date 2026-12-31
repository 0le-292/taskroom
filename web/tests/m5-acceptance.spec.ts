/// <reference lib="dom" />

import { expect, test, type Locator, type Page } from '@playwright/test';
import PocketBase from 'pocketbase';

import { en } from '../src/i18n/en';
import { newPhoneContext } from './phone';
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
// „Regale aussuchen“ is older than two available tasks. It only gets to the top of the Inbox when
// the server moves it there.
const creationOrder = [
  measure,
  chooseShelves,
  paint,
  inventory,
  electrician,
  buildShelves,
  outlets,
  workbench,
];

test.skip(!email || !password, 'Zugangsdaten der Wegwerf-Instanz fehlen');

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const inboxOn = (page: Page) => page.locator('section[aria-labelledby="inbox-heading"]');
const titles = (list: Locator) => list.locator('.task-row-content > .task-row-title');
// The sidebar groups may also hold tasks that other specs left behind.
const workshopTitles = (list: Locator) =>
  titles(list.getByRole('listitem').filter({ hasText: workshop }));
const groupToggle = (group: Locator, name: string) =>
  group.getByRole('button', { name: new RegExp(`^${name} \\d+$`) });
const projectLink = (main: Locator, name: string) =>
  main.getByRole('link').filter({ has: main.page().getByText(name, { exact: true }) });
const row = (list: Locator, title: string) =>
  list.getByRole('listitem').filter({ has: list.page().getByText(title, { exact: true }) });

let pb: PocketBase;
let earlierProjects: string[];

const projectIds = async () => (await pb.collection('projects').getFullList()).map(({ id }) => id);

test.beforeEach(async ({ baseURL }) => {
  pb = new PocketBase(baseURL);
  await pb.collection('users').authWithPassword(email, password);
  earlierProjects = await projectIds();
});

// Runs after a timeout too, and finds projects the test did not get to note down.
test.afterEach(async () => {
  const tasks = pb.collection('tasks');
  for (const project of await projectIds()) {
    if (earlierProjects.includes(project)) continue;
    for (const { id } of await tasks.getFullList({
      filter: pb.filter('project = {:project}', { project }),
    })) {
      await tasks.update(id, { project: '', deleted_at: new Date().toISOString() });
    }
    await pb.collection('projects').delete(project);
  }
});

// Alle fünf Szenarien aus der M5-Spec laufen mit denselben Tasks und zwei getrennten Anmeldungen.
test('Abnahme M5: am PC anlegen, am Handy weitermachen, am PC wiederfinden', async ({
  page: pc,
  browser,
}, info) => {
  test.skip(info.project.name.includes('phone'), 'Der Ablauf öffnet das Handy-Format selbst');
  test.setTimeout(60_000);

  const tasks = pb.collection('tasks');
  const phoneContext = await newPhoneContext(browser, info);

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
    await button(dialog, en.projects.save).click();
    const link = projectLink(main, name);
    await expect(link).toHaveAttribute('href', /^\/projects\/[^/]+$/);
    return (await link.getAttribute('href'))!.split('/').at(-1)!;
  }

  async function openProjectTask(title: string) {
    await row(steps, title).getByRole('link').click();
    await expect(button(main, en.task.rename(title))).toHaveText(title);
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
    await expect(workshopTitles(inbox)).toHaveText([...available].reverse());
    await groupToggle(blockedGroup, en.blockers.blocked).click();
    await expect(workshopTitles(blockedGroup)).toHaveText(blocked);
    await groupToggle(waiting, en.move.waiting).click();
    await expect(workshopTitles(waiting)).toHaveText([electrician]);
  }

  try {
    await signIn(pc, email, password);
    const workshopId = await test.step('1 · PC: Werkstatt anlegen und Tasks zuordnen', async () => {
      const id = await createProject(workshop);
      await projectLink(main, workshop).click();
      const addTask = main.getByRole('textbox', { name: en.projects.addTask });
      for (const title of creationOrder) {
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

    const savedTask = (title: string) =>
      tasks.getFirstListItem<{ status: string; today_mark: string }>(
        pb.filter('project = {:project} && title = {:title}', { project: workshopId, title }),
      );

    await test.step('2 · Handy: Blocker abhaken, freigewordene Task sehen und Undo', async () => {
      const phone = await phoneContext.newPage();
      await signIn(phone, email, password);
      await expectWorkshopGroups(phone);
      const inbox = inboxOn(phone);
      const blockedGroup = region(phone, en.blockers.blocked);
      const savedStatus = async () => (await savedTask(measure)).status;

      await button(inbox, en.task.completeTask(measure)).click();
      await expect(titles(inbox).first()).toHaveText(chooseShelves);
      await expect(workshopTitles(inbox)).toHaveText([chooseShelves, inventory, paint]);
      await expect(workshopTitles(blockedGroup)).toHaveText(blocked.slice(1));
      await expect.poll(savedStatus).toBe('done');
      await button(phone, en.toast.undo).click();
      await expect(workshopTitles(blockedGroup)).toHaveText(blocked);
      await expect(workshopTitles(inbox)).toHaveText([...available].reverse());
      await expect.poll(savedStatus).toBe('open');

      // Undo leaves everything as before. The Today mark is what the PC has to find again.
      await button(inbox, en.task.todayForTask(inventory)).click();
      await expect.poll(async () => (await savedTask(inventory)).today_mark).not.toBe('');
      await phone.mouse.move(0, 0);
      await shot(phone, 'phone-inbox');
    });

    await test.step('3 · PC: Stand vom Handy wiederfinden und Kreis abweisen', async () => {
      const inventoryMark = button(inboxOn(pc), en.task.todayForTask(inventory));
      await expect(inventoryMark).toHaveAttribute('aria-pressed', 'false');
      await pc.reload();
      await expect(inventoryMark).toHaveAttribute('aria-pressed', 'true');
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
      await expect(button(main, en.task.rename(buildShelves))).toHaveText(buildShelves);
      await expect(
        main.locator('.task-breadcrumb').getByRole('link', { name: workshop }),
      ).toBeVisible();
      await button(inspector, en.details.title).click();
      await expect(details.locator('.blocker-list').getByRole('link')).toHaveText([
        chooseShelves,
        paint,
        workbench,
      ]);
      await backToWorkshop();
      await expect(titles(steps)).toHaveText(projectSteps);
    });
  } finally {
    await phoneContext.close();
  }
});
