import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

test('a challenge link’s ghost runs alongside', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?debug&draw=60000&c=1-sprint-4242-900&p=4.5');
  await page.waitForFunction(() => !!window.__pokerCrash);
  await page.getByRole('button', { name: 'Take it on' }).click();
  await expect(page.locator('.stat.best dt')).toHaveText('Friend');
  await page.evaluate(() => window.__pokerCrash.step(300));
  await expect(page.locator('#best')).toHaveText('400 ▲');
  await expect(page.locator('.stat.best')).toHaveAttribute('data-race', 'behind');
  expect(errors).toEqual([]);
});
