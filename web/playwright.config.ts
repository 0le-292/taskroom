import { defineConfig, devices } from '@playwright/test';

/**
 * Abläufe im Browser gegen eine laufende Wegwerf-Instanz (Adresse aus TASKROOM_E2E_BASE_URL).
 * Aufgesetzt wird die Instanz von scripts/ci/browser.sh (auf GitHub und in der Codex-Umgebung).
 * Pixeldichte 1, damit die Screenshots genau 1280 × 800 bzw. 390 × 844 groß sind.
 * Je Browser ein PC- und ein Handy-Projekt; der Name mit „phone“ schaltet die Handy-Abläufe ein.
 * Firefox kennt kein echtes Handy-Gerät in Playwright: dort nur Handy-Größe mit Touch.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL: process.env.TASKROOM_E2E_BASE_URL ?? 'http://127.0.0.1:8090',
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
  },
  projects: [
    {
      name: 'webkit-desktop',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: 'webkit-phone',
      use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
    },
    {
      name: 'firefox-desktop',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
      },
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
