import type { Page } from '@playwright/test';

/** Waits until nothing moves any more, before a test measures positions or sizes. */
export async function atRest(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map(({ finished }) => finished)),
  );
}
