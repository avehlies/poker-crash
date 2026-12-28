import { expect, test } from '@playwright/test';
import { addPad, finishTimed, open, padFocus, press, screen, setDate, step, watchErrors } from './helpers';

test('controller only: play today’s tide, save, resume, finish and see it in the calendar', async ({ page }) => {
  const errors = watchErrors(page);
  await setDate(page, '2027-01-10');
  await addPad(page);
  await open(page);
  // Time passes only when stepped, so the clock and score are exact.
  await page.evaluate(() => window.__pokerCrash.pauseLoop(true));
  // A first launch points at Learn, which leads; the Daily Tide is just below.
  await press(page, 'down');
  const lead = page.getByRole('button', { name: /^Daily Tide #16/ });
  await expect(lead).toBeFocused();
  await press(page, 'a');
  expect(await screen(page)).toBe('daily');
  await expect(page.locator('#daily-title')).toHaveText('Daily Tide #16');
  await expect(page.locator('#daily-date')).toHaveText('Sunday, January 10');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused();
  await press(page, 'a');
  expect(await screen(page)).toBe('playing');
  await expect(page.locator('#timer')).toBeVisible();

  await step(page, 600);
  await page.evaluate(() => (window.__pokerCrash.getState().score = 1200));
  await press(page, 'start');
  await expect(page.getByRole('button', { name: 'Restart' })).toHaveCount(0);
  await padFocus(page, 'Save and quit');
  await press(page, 'a');
  await expect(lead).toBeFocused();
  await expect(lead).toContainText('Your run is waiting');

  await press(page, 'a');
  await expect(page.locator('#daily-state')).toContainText('2:50 left, 1,200 points');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
  await press(page, 'a');
  expect(await page.evaluate(() => [window.__pokerCrash.getState().tick, window.__pokerCrash.getState().score])).toEqual([600, 1200]);

  await finishTimed(page);
  await expect(page.locator('#over-title')).toHaveText('Time!');
  await expect(page.locator('#results')).toContainText('1,200');
  await expect(page.getByRole('button', { name: 'Share' })).toBeFocused();
  await padFocus(page, 'Calendar');
  await press(page, 'a');
  expect(await screen(page)).toBe('daily');
  const today = page.getByRole('button', { name: 'January 10, Daily Tide 16, played, 1,200 points, today' });
  await expect(today).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Play again for practice' })).toBeFocused();

  // December and back, staying on an arrow that still works.
  await padFocus(page, 'Previous month');
  await press(page, 'a');
  await expect(page.locator('#month-name')).toHaveText('December 2026');
  await expect(page.getByRole('button', { name: 'Next month' })).toBeFocused();
  await press(page, 'a');
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeFocused();

  await press(page, 'b');
  expect(await screen(page)).toBe('title');
  await expect(lead).toBeFocused();
  await expect(lead).toContainText('1,200 today');
  expect(errors).toEqual([]);
});
