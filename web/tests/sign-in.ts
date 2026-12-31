import { expect, test, type Page } from '@playwright/test';

import { en } from '../src/i18n/en';
import { requestsDone, trackRequests } from './requests';

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  trackRequests(page);
  await page.goto('/login');
  await page.getByLabel(en.login.email).fill(email);
  await page.getByLabel(en.login.password).fill(password);
  await page.getByRole('button', { name: en.login.submit }).click();
  await expect(page.getByRole('heading', { name: en.inbox.title })).toBeVisible();
  // The dark runs from playwright.config.ts must not turn light unnoticed, on either device.
  if (test.info().project.name.endsWith('-dark')) {
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
  }
  await requestsDone(page);
}
