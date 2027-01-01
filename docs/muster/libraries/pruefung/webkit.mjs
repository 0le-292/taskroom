// Wegwerf: kurzer Durchgang in WebKit (dieselbe Browser-Familie wie Safari). Läuft nur über muster-webkit.yml.
import { webkit, devices } from '@playwright/test';

const url = 'http://127.0.0.1:8765/index.html';
const browser = await webkit.launch();
let rot = false;
const pruefe = (name, ok, mehr = '') => {
  if (!ok) rot = true;
  console.log(ok ? 'OK  ' : 'ROT ', name, mehr);
};

async function seite(optionen) {
  const context = await browser.newContext(optionen);
  const page = await context.newPage();
  page.on('pageerror', (error) => pruefe('Fehler auf der Seite', false, error.message));
  await page.goto(url);
  return page;
}
const gehe = async (page, name) => {
  await page.locator('.ml-leiste nav button', { hasText: name }).click();
  await page.waitForTimeout(700);
};
const spalten = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.board-column')].map((c) =>
      [...c.querySelectorAll('.board-card:not([data-dnd-placeholder]) .board-card-title')]
        .slice(0, 3)
        .map((t) => t.textContent.slice(0, 8)),
    ),
  );

const phone = await seite(devices['iPhone 13']);
await gehe(phone, 'Undo');
pruefe('iPhone: Inbox da', (await phone.locator('.task-row').count()) > 5);
await phone.locator('.capture-fab').tap();
await phone.waitForTimeout(500);
pruefe('iPhone: Feld im Drawer hat Fokus', await phone.locator('.drawer-viewport input').evaluate((e) => e === document.activeElement));
await phone.locator('.drawer-viewport input').fill('Probe');
await phone.keyboard.press('Enter');
await phone.waitForTimeout(900);
pruefe('iPhone: erfasst, Drawer zu', (await phone.locator('.dialog').count()) === 0 && (await phone.getByText('Probe', { exact: true }).count()) === 1);
pruefe('iPhone: Fokus zurück am Plus', await phone.evaluate(() => document.activeElement.className === 'capture-fab'));
for (let i = 0; i < 3; i++) {
  await phone.locator('.task-row:not([aria-hidden]) button.task-check').nth(0).tap();
  await phone.waitForTimeout(700);
}
pruefe('iPhone: drei Undo', (await phone.locator('.toast').count()) === 3);
await phone.locator('.toast-action').last().tap();
await phone.waitForTimeout(700);
pruefe('iPhone: ältestes zurück', (await phone.locator('.toast').count()) === 2);
await gehe(phone, 'Sheets');
await phone.getByRole('button', { name: 'Move', exact: true }).tap();
await phone.waitForTimeout(600);
await phone.screenshot({ path: 'webkit-move.png' });
// Echte Fingerbewegungen kann Playwright in WebKit nicht, deshalb nachgestellte Berührungen.
await phone.evaluate(async () => {
  const ziel = document.querySelector('.dialog .dialog-title');
  const sende = (art, y) => {
    const t = new Touch({ identifier: 1, target: ziel, clientX: 150, clientY: y });
    const liste = art === 'touchend' ? [] : [t];
    ziel.dispatchEvent(new TouchEvent(art, { bubbles: true, cancelable: true, touches: liste, targetTouches: liste, changedTouches: [t] }));
  };
  sende('touchstart', 60);
  for (let y = 100; y <= 400; y += 50) {
    await new Promise((r) => setTimeout(r, 16));
    sende('touchmove', y);
  }
  sende('touchend', 400);
}).then(() => phone.waitForTimeout(600), (error) => console.log('INFO Berührung nicht nachstellbar:', error.message));
console.log('INFO Sheet nach Wischen offen:', await phone.locator('.dialog').count());

const pc = await seite({ viewport: { width: 1440, height: 900 } });
await gehe(pc, 'Ziehen');
console.log('INFO', JSON.stringify(await spalten(pc)));
const mitte = async (l) => {
  const b = await l.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const karte = (s, k) => pc.locator('.board-column').nth(s).locator('.board-card').nth(k);
const [ax, ay] = await mitte(karte(0, 0));
const [bx, by] = await mitte(karte(1, 1));
await pc.mouse.move(ax, ay);
await pc.mouse.down();
await pc.mouse.move(bx, by + 5, { steps: 15 });
await pc.waitForTimeout(300);
await pc.screenshot({ path: 'webkit-ziehen.png' });
await pc.mouse.up();
await pc.waitForTimeout(700);
pruefe('PC: Karte mit der Maus in Doing', (await spalten(pc))[1].includes('Estrich '), JSON.stringify(await spalten(pc)));
await karte(0, 0).locator('a').focus();
for (const taste of ['Space', 'ArrowRight', 'Space']) {
  await pc.keyboard.press(taste);
  await pc.waitForTimeout(500);
}
pruefe('PC: Karte mit der Tastatur in Doing', (await spalten(pc)).slice(1, 2).flat().includes('Elektrik') || (await pc.locator('.board-column').nth(1).getByText('Elektriker anrufen').count()) > 0);
await browser.close();
process.exit(rot ? 1 : 0);
