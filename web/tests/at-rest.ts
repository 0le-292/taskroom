import { expect, type Page } from '@playwright/test';

/** Waits until every running motion has ended, also while the mouse still holds something pressed. */
export async function motionsEnd(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map(({ finished }) => finished)),
  );
}

/** Waits until nothing moves or looks pressed any more, before a test measures positions or sizes. */
export async function atRest(page: Page): Promise<void> {
  await expect(page.locator('[data-pressed]')).toHaveCount(0);
  await motionsEnd(page);
}
