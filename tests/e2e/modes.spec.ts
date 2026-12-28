import { expect, test } from '@playwright/test';
import { boardIds, cellPoint, cursor, moves, open, screen, step, watchErrors, DRAWN_URL } from './helpers';

test('each mode starts, and the keyboard plays', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, DRAWN_URL);
  // First ever launch points at the tutorial.
  await expect(page.getByRole('button', { name: 'Learn to play' })).toBeFocused();
  for (const [name, mode] of [['Endless', 'endless'], ['Sprint (3 min)', 'sprint'], ['Learn', 'tutorial']] as const) {
    await page.getByRole('button', { name }).click();
    expect(await screen(page)).toBe('playing');
    expect(await page.evaluate(() => window.__pokerCrash.getMode())).toBe(mode);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Quit to title' }).click();
  }
  await page.getByRole('button', { name: 'Endless' }).focus();
  await page.keyboard.press('Enter');
  const before = await boardIds(page);
  await page.keyboard.press('d');
  await expect.poll(() => moves(page)).toBe(1);
  expect(await boardIds(page)).not.toEqual(before);
  expect(await cursor(page)).toEqual({ col: 3, row: 2 });

  // Endless reaches Kelp Market at level 4, with a banner and kelp.
  await page.evaluate(() => {
    const state = window.__pokerCrash.getState();
    state.level = 3;
    state.cleared = 87;
    state.board.splice(0, 3, ...[0, 1, 2].map((i) => ({ id: 900 + i, rank: 0, suit: i, coat: null, phase: 'settled' as const, timer: 0, chain: false })));
  });
  await step(page, 60);
  await expect(page.locator('#banner')).toContainText('Kelp Market');

  // Sprint ends on time with its own results; an early Back does not skip them.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Quit to title' }).click();
  await page.getByRole('button', { name: 'Sprint (3 min)' }).click();
  await page.evaluate(() => {
    window.__pokerCrash.getState().tick = 10799;
    window.__pokerCrash.step(600);
    // At once, inside the guard time, however slow the machine is.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', cancelable: true }));
  });
  expect(await screen(page)).toBe('over');
  await expect(page.locator('#over-title')).toHaveText('Time!');
  expect(errors).toEqual([]);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('touch: drag a tile, and break one with the Swell', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await page.getByRole('button', { name: 'Endless' }).tap();
    const from = await cellPoint(page, 1, 2);
    const to = await cellPoint(page, 3, 2);
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 4; i++) {
      const x = from.x + ((to.x - from.x) * i) / 4;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from.y }] });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => moves(page)).toBeGreaterThanOrEqual(1);
    await expect(page.locator('.controls .hint')).toContainText('Drag a tile');

    await page.evaluate(() => (window.__pokerCrash.getState().swell = 1000));
    const power = page.locator('[data-action="swell-break"]');
    await expect(power).toBeEnabled();
    await power.tap();
    await expect(power).toHaveAttribute('aria-pressed', 'true');
    await power.tap();
    await expect(power).toHaveAttribute('aria-pressed', 'false');
    await power.tap();
    const at = await page.evaluate(() => window.__pokerCrash.getState().board.findIndex((t) => t?.phase === 'settled'));
    const cell = await cellPoint(page, at % 6, Math.floor(at / 6));
    await page.touchscreen.tap(cell.x, cell.y);
    await expect.poll(() => page.evaluate(() => window.__pokerCrash.getState().broken)).toBe(1);
    await expect(power).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });
});

test('Swell break from the keyboard', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Endless' }).click();
  await page.evaluate(() => (window.__pokerCrash.getState().swell = 200));
  await page.keyboard.press('q');
  await expect.poll(() => page.evaluate(() => window.__pokerCrash.getState().broken)).toBe(1);
});
