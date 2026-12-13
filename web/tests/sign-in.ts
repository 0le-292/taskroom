import { expect, type Page } from '@playwright/test';

import { en } from '../src/i18n/en';

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(en.login.email).fill(email);
  await page.getByLabel(en.login.password).fill(password);
  await page.getByRole('button', { name: en.login.submit }).click();
  await expect(page.getByRole('heading', { name: en.inbox.title })).toBeVisible();
}
