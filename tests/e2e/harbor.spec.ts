import { expect, test } from '@playwright/test';
import { open, screen, watchErrors } from './helpers';

test('a harbor puzzle opens in its own setting and draws', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const solved = Array.from({ length: 30 }, (_, i) => `puzzle-${String(i + 1).padStart(2, '0')}`);
    localStorage.setItem('pokerCrash.save', JSON.stringify({ progress: { tutorialDone: true, solved } }));
  });
  await open(page);
  await page.getByRole('button', { name: /^Puzzles/ }).click();
  await page.getByRole('button', { name: /^Puzzle 31:/ }).click();
  expect(await screen(page)).toBe('playing');
  expect(errors).toEqual([]);
});
