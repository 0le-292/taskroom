import { devices, type Browser, type BrowserContext, type TestInfo } from '@playwright/test';

/**
 * A second, separately signed-in device in phone format, opened from a desktop run. WebKit gets the
 * iPhone settings, Firefox only the size and touch (see playwright.config.ts).
 */
export function newPhoneContext(browser: Browser, info: TestInfo): Promise<BrowserContext> {
  return browser.newContext({
    ...(info.project.name.startsWith('webkit') ? devices['iPhone 13'] : { hasTouch: true }),
    baseURL: info.project.use.baseURL,
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });
}
