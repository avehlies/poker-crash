import { expect, test } from '@playwright/test';
import { PUZZLES } from '../../src/levels/puzzles';
import { addPad, open, padFocus, padTo, press, screen, step, watchErrors } from './helpers';

test('controller only: settings, puzzle 1, Swell, pause and game over', async ({ page }) => {
  const errors = watchErrors(page);
  await addPad(page);
  await open(page);

  // Settings, with a slider, from the title grid: up from the lead button wraps to Versus, then the rows above.
  await press(page, 'up');
  await expect(page.getByRole('button', { name: 'Versus Play a friend' })).toBeFocused();
  await press(page, 'up');
  await expect(page.getByRole('button', { name: 'Looks' })).toBeFocused();
  await press(page, 'up');
  await press(page, 'right');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  await press(page, 'a');
  await expect(page.getByRole('slider', { name: 'Music volume' })).toBeFocused();
  await press(page, 'left');
  await expect(page.getByRole('slider', { name: 'Music volume' })).toHaveValue('70');
  await press(page, 'b');
  expect(await screen(page)).toBe('title');

  await press(page, 'up');
  await expect(page.getByRole('button', { name: 'Puzzles' })).toBeFocused();
  await press(page, 'a');
  expect(await screen(page)).toBe('puzzles');
  await press(page, 'right');
  await press(page, 'left');
  await press(page, 'a');
  expect(await screen(page)).toBe('playing');
  const [move] = PUZZLES[0]!.solution;
  await padTo(page, move!.col, move!.row);
  await press(page, move!.dir < 0 ? 'x' : 'b');
  await step(page, 120);
  await expect(page.locator('#over-title')).toHaveText('Solved!');
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();
  await press(page, 'a');
  expect(await screen(page)).toBe('playing');

  // Puzzle 2: a move, then Y takes it back.
  const [second] = PUZZLES[1]!.solution;
  await padTo(page, second!.col, second!.row);
  await press(page, second!.dir < 0 ? 'x' : 'b');
  await step(page, 30);
  await press(page, 'y');
  expect(await page.evaluate(() => window.__pokerCrash.getState().moves)).toBe(0);
  await press(page, 'start');
  await padFocus(page, 'Quit to title');
  await press(page, 'a');
  expect(await screen(page)).toBe('title');

  await padFocus(page, 'Endless');
  await press(page, 'a');
  await page.evaluate(() => (window.__pokerCrash.getState().swell = 200));
  await press(page, 'y');
  await expect.poll(() => page.evaluate(() => window.__pokerCrash.getState().broken)).toBe(1);
  await expect(page.locator('.controls .hint')).toContainText('Y: break');

  // Let the tide win without playing.
  await page.evaluate(() => {
    for (let i = 0; i < 200 && window.__pokerCrash.getScreen() === 'playing'; i++) window.__pokerCrash.step(100);
  });
  await expect(page.locator('#announce')).toContainText('Game over');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused();
  await press(page, 'a');
  expect(await screen(page)).toBe('playing');
  expect(errors).toEqual([]);
});
