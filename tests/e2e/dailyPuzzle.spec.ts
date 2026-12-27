import { expect, test, type Page } from '@playwright/test';
import { dailyPuzzle } from '../../src/app/dailyPuzzle';
import { DAILY_PUZZLES } from '../../src/levels/dailyPuzzles';
import { parseLayout, play, solve } from '../../tools/puzzles/sim';
import { cellPoint, open, overflow, screen, setDate, step, watchErrors } from './helpers';

/** Drags each move of a solution, waiting for the board to rest after each. */
async function solveOnScreen(page: Page) {
  const [text, par] = DAILY_PUZZLES[0]!;
  let board = parseLayout(text.split('/'));
  const solution = solve(board, par);
  if (!solution || solution === 'tooBig') throw new Error('unsolvable');
  for (const move of solution.moves) {
    const from = await cellPoint(page, move.col, move.row);
    const to = await cellPoint(page, move.col + move.dir, move.row);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await step(page, 300);
    board = play(board, move).board;
  }
}

test('the day’s puzzle is solved, counted once and shared', async ({ page }) => {
  const errors = watchErrors(page);
  await setDate(page, '2026-12-26');
  await open(page);
  await page.getByRole('button', { name: /^Puzzles/ }).click();
  await page.getByRole('button', { name: /Daily Puzzle #1/ }).click();
  await solveOnScreen(page);
  expect(await screen(page)).toBe('over');
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  expect(await overflow(page)).toEqual([]);
  const { par } = dailyPuzzle(1);
  expect(await page.evaluate(() => window.__pokerCrash.getSave().progress.puzzleDays[1])).toEqual({
    moves: par,
    solved: true,
    hint: false,
  });
  await page.getByRole('button', { name: 'Play again' }).click();
  await solveOnScreen(page);
  expect(await page.evaluate(() => window.__pokerCrash.getSave().progress.puzzleDays[1]!.moves)).toBe(par);
  await page.getByRole('button', { name: 'Puzzle list' }).click();
  await expect(page.getByRole('button', { name: /Solved in/ })).toBeVisible();
  expect(errors).toEqual([]);
});
