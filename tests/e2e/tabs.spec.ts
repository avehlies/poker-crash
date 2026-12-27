import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers';

test('a second tab does not undo what the first one saved', async ({ page, context }) => {
  const errors = watchErrors(page);
  await open(page);
  const other = await context.newPage();
  await open(other);

  await other.evaluate(() => {
    const save = window.__pokerCrash.getSave();
    save.progress.bestSprint = 4200;
    localStorage.setItem('pokerCrash.save', JSON.stringify(save));
  });
  await expect.poll(() => page.evaluate(() => window.__pokerCrash.getSave().progress.bestSprint)).toBe(4200);

  // Saving a setting here keeps the other tab's best.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'High contrast: off' }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('pokerCrash.save')!));
  expect(stored.progress.bestSprint).toBe(4200);
  expect(stored.settings.highContrast).toBe(true);
  expect(errors).toEqual([]);
});
