import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers';

test('the last seconds of a sprint are spoken, not only drawn', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  await page.getByRole('button', { name: /^Sprint/ }).click();
  await page.evaluate(() => {
    const state = window.__pokerCrash.getState();
    state.tick = state.config.timeLimit - 601;
    window.__pokerCrash.step(1);
  });
  await expect(page.locator('#announce')).toHaveText('10 seconds');
  expect(errors).toEqual([]);
});
