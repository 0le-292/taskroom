import { defineConfig, devices } from '@playwright/test';

/**
 * Abläufe im Browser gegen eine laufende Wegwerf-Instanz (Adresse aus TASKROOM_E2E_BASE_URL).
 * Aufgesetzt wird die Instanz von scripts/ci/browser.sh (auf GitHub und in der Codex-Umgebung).
 * Pixeldichte 1, damit die Screenshots genau 1280 × 800 bzw. 390 × 844 groß sind.
 * Je Browser ein PC- und ein Handy-Projekt; der Name mit „phone“ schaltet die Handy-Abläufe ein.
 * Firefox kennt kein echtes Handy-Gerät in Playwright: dort nur Handy-Größe mit Touch.
 * Die Projekte mit „dark“ am Ende wiederholen die Abnahme-Abläufe von M3 bis M6, M9 und M10 im dunklen Aussehen.
 *
 * Bekannter Fehler in WebKit (Playwright 1.62, gemessen in #105 und #142): Bricht die App eine Anfrage in den
 * ersten ein bis zwei Millisekunden wieder ab, kann der Netzwerkteil des Browsers seinen Speicher beschädigen.
 * Dann scheitert irgendeine spätere Anfrage: Die App zeigt „Not saved“, oder das nächste Neuladen schlägt fehl. In
 * der Ausgabe mit DEBUG=pw:browser steht an der Stelle „real_box->magic“ und später „WebKit encountered an
 * internal error“. Beides kommt auch in grünen Läufen vor. Die Ursache ist der Abbruch davor: dort suchen und
 * in der App vermeiden, nicht im Test warten (das half in der Messung nicht).
 */
const baseURL = process.env.TASKROOM_E2E_BASE_URL ?? 'http://127.0.0.1:8090';
const acceptanceInDark = {
  testMatch: /m(?:[3-69]|10)-acceptance\.spec\.ts$/,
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
