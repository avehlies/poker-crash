import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('a newcomer who leaves the lesson carries on where they were', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Learn to play' }).click();
  await page.locator('.controls [data-action="skip"]').click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Quit to title' }).click();
  await page.getByRole('button', { name: /Continue the lesson.*step 2 of 8/ }).click();
  expect((await page.evaluate(() => window.__pokerCrash.getTutorial())).index).toBe(1);
});
