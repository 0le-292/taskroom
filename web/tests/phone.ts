import { devices, type Browser, type BrowserContext, type TestInfo } from '@playwright/test';

/**
 * A second, separately signed-in device in phone format, opened from a desktop run. WebKit gets the
 * iPhone settings, Firefox only the size and touch (see playwright.config.ts). A dark run is dark here too.
 */
export function newPhoneContext(browser: Browser, info: TestInfo): Promise<BrowserContext> {
  const { storageState } = info.project.use;
  return browser.newContext({
    ...(info.project.name.startsWith('webkit') ? devices['iPhone 13'] : { hasTouch: true }),
    baseURL: info.project.use.baseURL,
    ...(storageState ? { storageState } : {}),
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });
}
