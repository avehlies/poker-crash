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

test('a missed day is late, practice does not count, and it all survives a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await setDate(page, '2027-01-09');
  await open(page);
  const lead = () => page.getByRole('button', { name: /^Daily Tide #/ });
  const results = () => page.evaluate(() => window.__pokerCrash.getSave().progress.daily);
  const setScore = (score: number) => page.evaluate((n) => (window.__pokerCrash.getState().score = n), score);

  // Yesterday and today on time.
  await lead().click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await setScore(500);
  await finishTimed(page);
  await page.getByRole('button', { name: 'Title' }).click();
  await setDate(page, '2027-01-10');
  await lead().click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await setScore(700);
  await finishTimed(page);
  await expect(page.locator('#results')).toContainText('Streak2');
  await page.getByRole('button', { name: 'Calendar' }).click();

  await page.getByRole('button', { name: /^January 5,/ }).click();
  await expect(page.locator('#daily-title')).toHaveText('Daily Tide #11');
  await expect(page.locator('#daily-state')).toContainText('You missed this one');
  await expect(page.getByRole('button', { name: 'Play this tide' })).toBeFocused();
  await page.keyboard.press('Enter');
  await setScore(900);
  await finishTimed(page);
  expect((await results())['11']).toMatchObject({ score: 900, late: true });

  await page.getByRole('button', { name: 'Practice this tide' }).click();
  expect(await page.evaluate(() => window.__pokerCrash.getDaily())).toEqual({ day: 11, practice: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Restart' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await setScore(2000);
  await finishTimed(page);
  await expect(page.locator('#results')).toContainText('Your daily score900');
  expect((await results())['11']).toMatchObject({ score: 900, best: 2000 });

  await page.reload();
  await page.waitForFunction(() => !!window.__pokerCrash);
  await expect(lead()).toContainText('700 today · 2-day streak');
  await expect(page.getByRole('button', { name: 'Endless' })).toBeFocused();
  await lead().click();
  await expect(page.locator('#daily-stats')).toHaveText('Streak2Longest2Days played3');
  await page.getByRole('button', { name: /^January 5, Daily Tide 11, played late/ }).click();
  await expect(page.locator('#daily-state')).toContainText('personal best 2,000 · played later');

  // A reload in the middle of a counted run resumes it; resetting progress drops it.
  await page.getByRole('button', { name: /^January 4,/ }).click();
  await page.getByRole('button', { name: 'Play this tide' }).click();
  await step(page, 60);
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForFunction(() => !!window.__pokerCrash);
  await lead().click();
  await page.getByRole('button', { name: /^January 4,/ }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reset progress' }).click();
  await page.getByRole('button', { name: 'Yes, reset' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await lead().click();
  await page.getByRole('button', { name: /^January 4,/ }).click();
  await expect(page.getByRole('button', { name: 'Play this tide' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a finished Daily Tide offers today’s Daily Puzzle', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  await page.getByRole('button', { name: /^Daily Tide #/ }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await finishTimed(page);
  await page.getByRole('button', { name: 'Next: today’s Daily Puzzle' }).click();
  expect(await screen(page)).toBe('playing');
  expect(await page.evaluate(() => window.__pokerCrash.getMode())).toBe('puzzle');
  await expect(page.locator('#coach-title')).toContainText('Daily Puzzle');
  expect(errors).toEqual([]);
});
