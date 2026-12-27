import { expect, test } from '@playwright/test';
import { open, overflow, screen, watchErrors } from './helpers';

test('a finished look can be chosen and is kept', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem('pokerCrash.save')) {
      localStorage.setItem('pokerCrash.save', JSON.stringify({ progress: { tutorialDone: true } }));
    }
  });
  await open(page);
  await page.getByRole('button', { name: 'Looks' }).click();
  expect(await screen(page)).toBe('looks');
  await expect(page.locator('[data-action="glass-sunset"]')).toBeDisabled();
  await page.locator('[data-action="outfit-harbor"]').click();
  await expect(page.locator('[data-action="outfit-harbor"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await overflow(page)).toEqual([]);
  await page.reload();
  await page.waitForFunction(() => !!window.__pokerCrash);
  expect(await page.evaluate(() => window.__pokerCrash.getSave().settings.outfit)).toBe('harbor');
  expect(errors).toEqual([]);
});
