import { defineConfig, devices } from '@playwright/test';

/**
 * Abläufe im Browser gegen eine laufende Wegwerf-Instanz (Adresse aus TASKROOM_E2E_BASE_URL).
 * Aufgesetzt wird die Instanz von scripts/ci/browser.sh (auf GitHub und in der Codex-Umgebung).
 * Pixeldichte 1, damit die Screenshots genau 1280 × 800 bzw. 390 × 844 groß sind.
 * Je Browser ein PC- und ein Handy-Projekt; der Name mit „phone“ schaltet die Handy-Abläufe ein.
 * Firefox kennt kein echtes Handy-Gerät in Playwright: dort nur Handy-Größe mit Touch.
 * Die Projekte mit „dark“ am Ende wiederholen die Abnahme-Abläufe von M3 bis M6 und M9 im dunklen Aussehen.
 *
 * Bekannter Fehler in WebKit (Playwright 1.62, gemessen in #105): Selten verliert der Browser die Verbindung zu
 * seinem Netzwerkteil. Alle offenen Anfragen brechen dann ab und localStorage liest sich kurz leer. Die App zeigt
 * „Not saved“ und behält den Text. Erkennbar an „WebKit encountered an internal error“ in der Ausgabe mit
 * DEBUG=pw:browser. Ohne diesen Beleg ist ein roter Lauf nicht damit erklärt.
 */
const baseURL = process.env.TASKROOM_E2E_BASE_URL ?? 'http://127.0.0.1:8090';
const acceptanceInDark = {
  testMatch: /m[3-69]-acceptance\.spec\.ts$/,
  storageState: {
    cookies: [],
    origins: [
      {
        origin: new URL(baseURL).origin,
        localStorage: [{ name: 'taskroom.appearance', value: 'dark' }],
      },
    ],
  },
};
const webkitDesktop = {
  ...devices['Desktop Safari'],
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
};
const firefoxDesktop = {
  ...devices['Desktop Firefox'],
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
};

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL,
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
  },
  projects: [
    { name: 'webkit-desktop', use: webkitDesktop },
    {
      name: 'webkit-desktop-dark',
      testMatch: acceptanceInDark.testMatch,
      use: { ...webkitDesktop, storageState: acceptanceInDark.storageState },
    },
    {
      name: 'webkit-phone',
      use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
    },
    { name: 'firefox-desktop', use: firefoxDesktop },
    {
      name: 'firefox-desktop-dark',
      testMatch: acceptanceInDark.testMatch,
      use: { ...firefoxDesktop, storageState: acceptanceInDark.storageState },
    },
    {
      name: 'firefox-phone',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        hasTouch: true,
      },
    },
  ],
});
